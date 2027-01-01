import { createECDH, randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import webpush from "web-push";

import { db } from "db/config.server";
import { role, userRoles } from "db/schema";
import { action as eventAction } from "~/routes/event.$eventId/route";
import { action as newEventAction } from "~/routes/home.new-event";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { insertPushSubscription } from "../db/pushSubscriptions";
import { insertOrUpdateExternalUser, insertUser, updateUser } from "../db/user";

type Email = { to: string; subject: string; html: string };

const BATCH_URL = "https://api.resend.com/emails/batch";

let emails: Email[] = [];
let pushed: string[] = [];

const server = setupServer(
   http.post<never, Email[]>(BATCH_URL, async ({ request }) => {
      const batch = await request.json();
      if (batch.some(({ to }) => !to.includes("@"))) {
         return HttpResponse.json({ name: "validation_error" }, { status: 422 });
      }
      emails.push(...batch);
      return HttpResponse.json({ data: batch.map(() => ({ id: crypto.randomUUID() })) });
   }),
   http.post<{ name: string }>("https://push.example.com/:name", ({ params }) => {
      pushed.push(params.name);
      return new HttpResponse(null, { status: 201 });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   vi.stubEnv("PWA_PUBLIC_KEY", publicKey);
   vi.stubEnv("PWA_PRIVATE_KEY", privateKey);
   server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
   server.resetHandlers();
   emails = [];
   pushed = [];
});
afterAll(() => {
   server.close();
   vi.unstubAllEnvs();
});

type UserOptions = { wantsEmail?: boolean; hasPush?: boolean; roleName?: RoleName };

const addUser = async (name: string, { wantsEmail = true, hasPush = false, roleName }: UserOptions = {}) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name, roleName);
   await updateUser(userId, { subscribe: wantsEmail });
   if (hasPush) {
      const endpoint = `https://push.example.com/${name}`;
      const p256dh = createECDH("prime256v1").generateKeys("base64url");
      await insertPushSubscription(userId, endpoint, {
         endpoint,
         keys: { p256dh, auth: randomBytes(16).toString("base64url") },
      });
   }
   return userId;
};

const addMember = (name: string, options?: UserOptions) => addUser(name, { ...options, roleName: RoleName.Member });

const createRequest = async (path: string, method: string, fields: Record<string, string>) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: "kari", email: "kari@example.com", name: "kari", photo: undefined });
   return new Request(`https://gata.example.com${path}`, {
      method,
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
      body: new URLSearchParams(fields),
   });
};

const hyttetur = {
   title: "Hyttetur",
   description: "",
   startDate: "2027-06-05",
   startTime: "18:30",
   visibility: "everyone",
};

/** Kari creates the event */
const createEvent = async (fields: Record<string, string> = {}) => {
   const request = await createRequest("/home/new-event", "POST", { ...hyttetur, ...fields });
   await newEventAction({ request, params: {} } as Parameters<typeof newEventAction>[0]);
   const events = await db.query.gataEvent.findMany();
   expect(events).toHaveLength(1);
   return events[0];
};

const updateEvent = async (eventId: number, fields: Record<string, string> = {}) => {
   const request = await createRequest(`/event/${eventId}`, "PUT", { intent: "updateEvent", ...hyttetur, ...fields });
   await eventAction({ request, params: { eventId: String(eventId) } } as Parameters<typeof eventAction>[0]);
};

const getRecipients = () => emails.map(({ to }) => to).sort();

describe("email about a new event", () => {
   it("goes to the other members who want email and don't have push", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("per");
      await addMember("push", { hasPush: true });
      await addMember("uten-epost", { wantsEmail: false });
      await addUser("ikke-medlem");

      await createEvent();

      expect(getRecipients()).toEqual(["ola@example.com", "per@example.com"]);
      expect(pushed).toEqual(["push"]);
   });

   it("has the title, date, time and a link to the event", async () => {
      await addMember("kari");
      await addMember("ola");

      const { id } = await createEvent();

      expect(emails).toHaveLength(1);
      expect(emails[0].subject).toContain("Hyttetur");
      expect(emails[0].html).toContain("Hyttetur");
      expect(emails[0].html).toContain("lørdag 5. juni 2027");
      expect(emails[0].html).toContain("18:30");
      expect(emails[0].html).toContain(`href="https://gata.example.com/event/${id}"`);
   });

   it("has both dates when the event lasts several days", async () => {
      await addMember("kari");
      await addMember("ola");

      await createEvent({ endDate: "2027-06-07" });

      expect(emails[0].html).toContain("lørdag 5. juni 2027 – mandag 7. juni 2027");
   });

   it("says so when the date and time are not decided", async () => {
      await addMember("kari");
      await addMember("ola");

      await createEvent({ startDate: "", startTime: "" });

      expect(emails[0].html).toContain("Dato: Ikke bestemt enda");
      expect(emails[0].html).toContain("Tidspunkt: Ikke bestemt enda");
   });

   it("shows a title with HTML as text", async () => {
      await addMember("kari");
      await addMember("ola");

      await createEvent({ title: '<a href="https://evil.example.com">Øl & vin</a>' });

      expect(emails[0].html).toContain("&lt;a href=&quot;https://evil.example.com&quot;&gt;Øl &amp; vin&lt;/a&gt;");
   });

   it("is sent when the event becomes visible for everyone, and not when it's changed after that", async () => {
      await addMember("kari");
      await addMember("ola");

      const { id } = await createEvent({ visibility: "event-organizers" });
      expect(emails).toEqual([]);

      await updateEvent(id);
      expect(getRecipients()).toEqual(["ola@example.com"]);

      await updateEvent(id, { title: "Hyttetur til fjells" });
      expect(emails).toHaveLength(1);
   });

   it.each([404, 410])("goes to a member whose only push subscription is gone (%i)", async (status) => {
      server.use(http.post("https://push.example.com/:name", () => new HttpResponse(null, { status })));
      await addMember("kari");
      await addMember("ola", { hasPush: true });

      await createEvent();

      expect(getRecipients()).toEqual(["ola@example.com"]);
   });

   it("goes once to a member who has the role twice", async () => {
      await addMember("kari");
      const ola = await addMember("ola");
      const [{ id: roleId }] = await db.select().from(role).where(eq(role.roleName, RoleName.Member));
      await db.insert(userRoles).values({ usersId: ola, roleId });

      await createEvent();

      expect(getRecipients()).toEqual(["ola@example.com"]);
   });

   it("reaches the others when a member has an invalid address", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("per");
      await insertOrUpdateExternalUser({ id: "per", email: "", name: "per", photo: undefined });

      await createEvent();

      expect(getRecipients()).toEqual(["ola@example.com"]);
   });

   it("links to the configured address, whatever the request says", async () => {
      vi.stubEnv("APP_ORIGIN", "https://gataersamla.no");
      await addMember("kari");
      await addMember("ola");

      const { id } = await createEvent();
      vi.stubEnv("APP_ORIGIN", undefined);

      expect(emails[0].html).toContain(`href="https://gataersamla.no/event/${id}"`);
   });

   it("doesn't stop the event from being created when it fails", async () => {
      server.use(http.post(BATCH_URL, () => HttpResponse.error()));
      await addMember("kari");
      await addMember("ola");

      expect(await createEvent()).toMatchObject({ title: "Hyttetur", visibility: "everyone" });
   });
});

it("refuses to create an event for a user who isn't a member", async () => {
   await addUser("kari");
   const request = await createRequest("/home/new-event", "POST", hyttetur);
   await expect(newEventAction({ request, params: {} } as Parameters<typeof newEventAction>[0])).rejects.toMatchObject({
      status: 403,
   });
   expect(await db.query.gataEvent.findMany()).toEqual([]);
});
