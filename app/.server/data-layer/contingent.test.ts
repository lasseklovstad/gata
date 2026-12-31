import { createECDH, randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";

import { db } from "db/config.server";
import { user } from "db/schema";
import { RoleName } from "~/utils/roleUtils";

import { sendContingentReminders } from "./contingent";
import { updateContingent } from "../db/contigent";
import { insertPushSubscription } from "../db/pushSubscriptions";
import { insertOrUpdateExternalUser, insertUser, updateLinkedExternalUsers, updatePrimaryEmail } from "../db/user";

type Email = { to: string; subject: string; html: string };

const RESEND_URL = "https://api.resend.com/emails/batch";
const PUSH_URL = "https://push.example.com/:name";

let pushed: string[] = [];
let timesToLive: number[] = [];
let emails: Email[] = [];
let acceptedKeys = new Set<string | null>();

// Like Resend, ignores emails with a key it has already accepted
const acceptEmails = async (request: Request) => {
   const key = request.headers.get("Idempotency-Key");
   if (key === null || !acceptedKeys.has(key)) emails.push(...((await request.json()) as Email[]));
   acceptedKeys.add(key);
};

const server = setupServer(
   http.post<{ name: string }>(PUSH_URL, ({ params, request }) => {
      timesToLive.push(Number(request.headers.get("TTL")));
      pushed.push(params.name);
      return new HttpResponse(null, { status: 201 });
   }),
   http.post(RESEND_URL, async ({ request }) => {
      await acceptEmails(request);
      return HttpResponse.json({ data: [] });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   vi.stubEnv("PWA_PUBLIC_KEY", publicKey);
   vi.stubEnv("PWA_PRIVATE_KEY", privateKey);
   vi.stubEnv("DEFAULT_CONTINGENT_SIZE", "600");
   vi.stubEnv("CONTINGENT_BANK", "1234.56.78901");
   vi.stubEnv("APP_ORIGIN", "https://gata.example.com");
   server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
   server.resetHandlers();
   timesToLive = [];
   pushed = [];
   emails = [];
   acceptedKeys = new Set();
});
afterAll(() => {
   server.close();
   vi.unstubAllEnvs();
});

const addUser = async (name: string, roleName?: RoleName) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name, roleName);
   const endpoint = `https://push.example.com/${name}`;
   const keys = {
      p256dh: createECDH("prime256v1").generateKeys("base64url"),
      auth: randomBytes(16).toString("base64url"),
   };
   await insertPushSubscription(userId, endpoint, { endpoint, keys });
   return userId;
};

const emailedTo = () => emails.map((email) => email.to).sort();

/** 10:00 in Norway in the winter */
const firstReminder = new Date("2026-11-24T09:00:00Z");

describe("when the contingent reminders are sent", () => {
   it("is 4 weeks, 2 weeks, 1 week and 2 days before the meeting on 22 December", async () => {
      await addUser("kari", RoleName.Member);
      const pushDays: string[] = [];
      const emailDays: string[] = [];
      for (let day = new Date("2026-11-01T11:00:00Z"); day.getUTCFullYear() === 2026; ) {
         pushed = [];
         emails = [];
         await sendContingentReminders(day);
         const date = day.toISOString().slice(0, 10);
         if (pushed.length > 0) pushDays.push(date);
         if (emails.length > 0) emailDays.push(date);
         day = new Date(day.valueOf() + 24 * 60 * 60 * 1000);
      }
      const expected = ["2026-11-24", "2026-12-08", "2026-12-15", "2026-12-20"];
      expect(pushDays).toEqual(expected);
      expect(emailDays).toEqual(expected);
   });

   it("is once a day, from 10 in Norway and not at night", async () => {
      await addUser("kari", RoleName.Member);
      await sendContingentReminders(new Date("2026-11-24T08:59:00Z"));
      await sendContingentReminders(new Date("2026-11-24T20:00:00Z"));
      expect([pushed, emails]).toEqual([[], []]);

      await sendContingentReminders(firstReminder);
      await sendContingentReminders(new Date("2026-11-24T09:10:00Z"));
      expect(pushed).toEqual(["kari"]);
      expect(emailedTo()).toEqual(["kari@example.com"]);
   });
});

describe("who gets a contingent reminder", () => {
   it("is members who haven't paid this year", async () => {
      await addUser("ingenting", RoleName.Member);
      await updateContingent(await addUser("betalt", RoleName.Member), 2026, true, 600);
      await updateContingent(await addUser("ikkeBetalt", RoleName.Member), 2026, false, 600);
      await updateContingent(await addUser("betaltIFjor", RoleName.Member), 2025, true, 600);
      await addUser("fremmed");

      await sendContingentReminders(firstReminder);
      expect(pushed.sort()).toEqual(["betaltIFjor", "ikkeBetalt", "ingenting"]);
      expect(emailedTo()).toEqual(["betaltIFjor@example.com", "ikkeBetalt@example.com", "ingenting@example.com"]);
   });

   it("is reached on their primary email, also when they don't subscribe to other emails", async () => {
      const kari = await addUser("kari", RoleName.Member);
      await insertOrUpdateExternalUser({ id: "jobb", email: "jobb@example.com", name: "jobb", photo: undefined });
      await updateLinkedExternalUsers(kari, ["kari", "jobb"]);
      await updatePrimaryEmail(kari, "jobb");
      await db.update(user).set({ subscribe: false }).where(eq(user.id, kari));

      await sendContingentReminders(firstReminder);
      expect(emailedTo()).toEqual(["jobb@example.com"]);
   });
});

it("tells the member what to pay, and where", async () => {
   const ola = await addUser("ola", RoleName.Member);
   const kari = await addUser("kari", RoleName.Member);
   await updateContingent(kari, 2026, false, 300);

   await sendContingentReminders(firstReminder);
   const getHtml = (name: string) => emails.find((email) => email.to === `${name}@example.com`)?.html;
   expect(getHtml("kari")).toContain("300kr til 1234.56.78901");
   expect(getHtml("ola")).toContain("600kr til 1234.56.78901");
   expect(getHtml("ola")).toContain(`https://gata.example.com/member/${ola}`);
});

it("doesn't show the push notification after the day is over", async () => {
   await addUser("kari", RoleName.Member);
   await sendContingentReminders(firstReminder);
   expect(timesToLive).toEqual([14 * 60 * 60]);
});

describe("when something fails", () => {
   it("sends the emails later the same day, without repeating the push notifications", async () => {
      await addUser("kari", RoleName.Member);
      server.use(http.post(RESEND_URL, () => new HttpResponse(null, { status: 500 }), { once: true }));
      await expect(sendContingentReminders(firstReminder)).rejects.toThrow();
      expect(emails).toEqual([]);

      await sendContingentReminders(new Date("2026-11-24T09:10:00Z"));
      expect(emailedTo()).toEqual(["kari@example.com"]);
      expect(pushed).toEqual(["kari"]);
   });

   it("doesn't send the emails twice if the answer from Resend is lost", async () => {
      await addUser("kari", RoleName.Member);
      server.use(
         http.post(
            RESEND_URL,
            async ({ request }) => {
               await acceptEmails(request);
               return HttpResponse.error();
            },
            { once: true }
         )
      );
      await expect(sendContingentReminders(firstReminder)).rejects.toThrow();
      await sendContingentReminders(new Date("2026-11-24T09:10:00Z"));
      expect(emails).toHaveLength(1);
   });

   it("sends the push notifications later the same day if no one was reached, without repeating the emails", async () => {
      await addUser("kari", RoleName.Member);
      server.use(http.post(PUSH_URL, () => new HttpResponse(null, { status: 503 }), { once: true }));
      await expect(sendContingentReminders(firstReminder, [])).rejects.toThrow();
      await sendContingentReminders(new Date("2026-11-24T09:10:00Z"), []);
      expect(pushed).toEqual(["kari"]);
      expect(emails).toHaveLength(1);
   });

   it("doesn't repeat the push notifications to those who were reached", async () => {
      await addUser("kari", RoleName.Member);
      await addUser("ola", RoleName.Member);
      server.use(http.post("https://push.example.com/ola", () => new HttpResponse(null, { status: 503 })));
      await expect(sendContingentReminders(firstReminder, [])).rejects.toThrow();
      await sendContingentReminders(new Date("2026-11-24T09:10:00Z"), []);
      expect(pushed).toEqual(["kari"]);
   });

   it("sends the emails even if the push service is down", async () => {
      await addUser("kari", RoleName.Member);
      server.use(http.post(PUSH_URL, () => new HttpResponse(null, { status: 503 })));
      await expect(sendContingentReminders(firstReminder, [])).rejects.toThrow();
      expect(emailedTo()).toEqual(["kari@example.com"]);
   });
});
