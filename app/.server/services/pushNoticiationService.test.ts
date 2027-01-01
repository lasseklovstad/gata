import { createECDH, randomBytes } from "node:crypto";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import webpush, { type PushSubscription } from "web-push";

import { sendPushLostEmails } from "./pushLostEmail";
import { sendPushNotification } from "./pushNoticiationService";
import { getSubscriptionByUserId, insertPushSubscription, turnOffPushSubscription } from "../db/pushSubscriptions";
import { insertOrUpdateExternalUser, insertUser } from "../db/user";

type Email = { to: string; subject: string; html: string };

let emails: Email[] = [];

/** The device decides what the push service answers, like https://push.example.com/410/phone */
const server = setupServer(
   http.post<{ status: string }>(
      "https://push.example.com/:status/:device",
      ({ params }) => new HttpResponse(null, { status: Number(params.status) })
   ),
   http.post<never, Email[]>("https://api.resend.com/emails/batch", async ({ request }) => {
      emails.push(...(await request.json()));
      return HttpResponse.json({ data: [] });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   vi.stubEnv("PWA_PUBLIC_KEY", publicKey);
   vi.stubEnv("PWA_PRIVATE_KEY", privateKey);
   vi.stubEnv("APP_ORIGIN", "https://gata.example.com");
   server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
   server.resetHandlers();
   emails = [];
});
afterAll(() => {
   server.close();
   vi.unstubAllEnvs();
});

const addDevice = (userId: string, path: string) => {
   const endpoint = `https://push.example.com/${path}`;
   const p256dh = createECDH("prime256v1").generateKeys("base64url");
   return insertPushSubscription(userId, endpoint, {
      endpoint,
      keys: { p256dh, auth: randomBytes(16).toString("base64url") },
   });
};

const addUser = async (name: string, devices: string[]) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name);
   for (const device of devices) await addDevice(userId, device);
   return userId;
};

/** Sends a notification, and then the emails like the reminder schedule does */
const notify = async (...userIds: string[]) => {
   await push(...userIds);
   await sendPushLostEmails(new Date());
};

const push = async (...userIds: string[]) => {
   const subscriptions = (await Promise.all(userIds.map(getSubscriptionByUserId))).flat();
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      { body: "Hei" }
   );
};

describe("when push no longer works on a device", () => {
   it.each([404, 410])("emails the user how to turn it on again (%i)", async (status) => {
      const kari = await addUser("kari", [`${status}/phone`]);
      const ola = await addUser("ola", ["201/phone"]);

      await notify(kari, ola);

      expect(emails.map(({ to }) => to)).toEqual(["kari@example.com"]);
      expect(emails[0].html).toContain('href="https://gata.example.com/home"');
   });

   it("sends one email when several devices stop working at once", async () => {
      const kari = await addUser("kari", ["410/phone", "410/laptop"]);
      await notify(kari);
      expect(emails).toHaveLength(1);
   });

   it("sends one email when several notifications fail at once", async () => {
      const kari = await addUser("kari", ["410/phone"]);
      await Promise.all([push(kari), push(kari)]);
      await sendPushLostEmails(new Date());
      expect(emails).toHaveLength(1);
   });

   it("doesn't bother a user who still has push on another device", async () => {
      const kari = await addUser("kari", ["410/old-phone", "201/new-phone"]);
      await notify(kari);
      expect(emails).toEqual([]);
   });

   it("doesn't ask the user to turn it on again after a temporary error", async () => {
      const kari = await addUser("kari", ["503/phone"]);
      await notify(kari);
      expect(emails).toEqual([]);
      expect(await getSubscriptionByUserId(kari)).toHaveLength(1);
   });

   it("emails again if it stops working after it was turned on again", async () => {
      const kari = await addUser("kari", ["410/phone"]);
      await notify(kari);
      await addDevice(kari, "410/phone-again");
      await notify(kari);
      expect(emails).toHaveLength(2);
   });

   it("tries the email again later when it couldn't be sent, but only until it's sent", async () => {
      const kari = await addUser("kari", ["410/phone"]);
      server.use(
         http.post("https://api.resend.com/emails/batch", () => new HttpResponse(null, { status: 429 }), { once: true })
      );
      await notify(kari);
      expect(emails).toEqual([]);

      await sendPushLostEmails(new Date());
      await sendPushLostEmails(new Date());
      expect(emails.map(({ to }) => to)).toEqual(["kari@example.com"]);
   });

   it("doesn't email twice when Resend accepted the email but the answer was lost", async () => {
      const accepted = new Map<string, Email[]>();
      let isAnswerLost = true;
      // Like Resend, ignores emails with a key it has already accepted
      server.use(
         http.post<never, Email[]>("https://api.resend.com/emails/batch", async ({ request }) => {
            const key = request.headers.get("Idempotency-Key")!;
            if (!accepted.has(key)) accepted.set(key, await request.json());
            return isAnswerLost ? HttpResponse.error() : HttpResponse.json({ data: [] });
         })
      );
      const kari = await addUser("kari", ["410/phone"]);
      const ola = await addUser("ola", ["410/laptop"]);
      await notify(kari);
      isAnswerLost = false;
      await notify(ola);

      const recipients = [...accepted.values()].flat().map(({ to }) => to);
      expect(recipients.sort()).toEqual(["kari@example.com", "ola@example.com"]);
   });

   it("doesn't ask a user who turned push off, when an old device stops working", async () => {
      const kari = await addUser("kari", ["410/old-phone", "201/new-phone"]);
      turnOffPushSubscription(kari, "https://push.example.com/201/new-phone");
      await notify(kari);
      expect(emails).toEqual([]);
      expect(await getSubscriptionByUserId(kari)).toEqual([]);
   });

   it("emails a user who turned push off and on again before it stopped working", async () => {
      const kari = await addUser("kari", ["201/phone"]);
      turnOffPushSubscription(kari, "https://push.example.com/201/phone");
      await addDevice(kari, "410/phone");
      await notify(kari);
      expect(emails.map(({ to }) => to)).toEqual(["kari@example.com"]);
   });

   it("doesn't email a user who turned push on again before the email was sent", async () => {
      const kari = await addUser("kari", ["410/phone"]);
      await push(kari);
      await addDevice(kari, "201/phone");
      await sendPushLostEmails(new Date());
      expect(emails).toEqual([]);
   });

   it("sends one email at a time, so Resend doesn't refuse other emails", async () => {
      const sentAt: number[] = [];
      server.use(
         http.post("https://api.resend.com/emails/batch", () => {
            sentAt.push(Date.now());
            return HttpResponse.json({ data: [] });
         })
      );
      const kari = await addUser("kari", ["410/phone"]);
      const ola = await addUser("ola", ["410/laptop"]);
      await notify(kari, ola);
      expect(sentAt).toHaveLength(2);
      expect(sentAt[1] - sentAt[0]).toBeGreaterThan(900);
   });

   it("reaches the others when a user has an invalid address", async () => {
      const kari = await addUser("kari", ["410/phone"]);
      const ola = await addUser("ola", ["410/laptop"]);
      await insertOrUpdateExternalUser({ id: "ola", email: "", name: "ola", photo: undefined });
      await notify(kari, ola);
      expect(emails.map(({ to }) => to)).toEqual(["kari@example.com"]);
   });
});
