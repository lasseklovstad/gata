import { createECDH, randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import webpush from "web-push";

import { db } from "db/config.server";
import { role, userRoles } from "db/schema";
import { getRecapYears, publishLastYearsRecap } from "~/.server/data-layer/yearlyRecap";
import { getRecentActivity } from "~/.server/db/eventOverview";
import { insertEvent } from "~/.server/db/gataEvent";
import { insertPushSubscription } from "~/.server/db/pushSubscriptions";
import { getUser, insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { insertPublishedRecap } from "~/.server/db/yearlyRecap";
import { sessionStorage } from "~/utils/auth.server";
import { getDateInNorway } from "~/utils/date.utils";
import { RoleName } from "~/utils/roleUtils";

import { action, loader } from "./route";

let notified: string[] = [];

const server = setupServer(
   http.post<{ name: string }>("https://push.example.com/:name", ({ params }) => {
      notified.push(params.name);
      return new HttpResponse(null, { status: 201 });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   process.env.PWA_PUBLIC_KEY = publicKey;
   process.env.PWA_PRIVATE_KEY = privateKey;
   server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
   notified = [];
});
afterAll(() => server.close());

const addUser = async (name: string, roles: RoleName[]) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name);
   for (const roleName of roles) {
      const [{ id }] = await db.select().from(role).where(eq(role.roleName, roleName));
      await db.insert(userRoles).values({ usersId: userId, roleId: id });
   }
   const endpoint = `https://push.example.com/${name}`;
   const keys = {
      p256dh: createECDH("prime256v1").generateKeys("base64url"),
      auth: randomBytes(16).toString("base64url"),
   };
   await insertPushSubscription(userId, endpoint, { endpoint, keys });
   return userId;
};

const createArgs = async (loggedInAs: string, year: number, method: string) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: loggedInAs, email: `${loggedInAs}@example.com`, name: loggedInAs, photo: undefined });
   const request = new Request(`http://localhost/recap/${year}`, {
      method,
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
   });
   return { request, params: { year: String(year) } };
};

const load = async (loggedInAs: string, year: number) =>
   loader((await createArgs(loggedInAs, year, "GET")) as Parameters<typeof loader>[0]);
const publish = async (loggedInAs: string, year: number) =>
   action((await createArgs(loggedInAs, year, "POST")) as Parameters<typeof action>[0]);

const lastYear = Number(getDateInNorway(new Date()).slice(0, 4)) - 1;

describe("publishing a recap", () => {
   it("notifies the other members once, and shows it on the home page", async () => {
      await addUser("admin", [RoleName.Member, RoleName.Admin]);
      const kari = await addUser("kari", [RoleName.Member]);
      await addUser("ola", [RoleName.Member]);
      await addUser("fremmed", []);
      await insertEvent({ title: "Hyttetur", description: "", createdBy: kari, startDate: `${lastYear}-06-01` });
      expect(await load("admin", lastYear)).toMatchObject({ canPublish: true });

      await publish("admin", lastYear);
      expect(notified.sort()).toEqual(["kari", "ola"]);
      expect(await getRecentActivity(kari)).toMatchObject([{ type: "recap", id: lastYear }]);

      expect(await load("admin", lastYear)).toMatchObject({ canPublish: false });
      await expect(publish("admin", lastYear)).rejects.toMatchObject({ status: 400 });
      expect(notified).toHaveLength(2);
   });

   it("is refused for members that are not admins", async () => {
      await addUser("kari", [RoleName.Member]);
      await addUser("ola", [RoleName.Member]);
      expect(await load("kari", lastYear)).toMatchObject({ canPublish: false });
      await expect(publish("kari", lastYear)).rejects.toMatchObject({ status: 403 });
      expect(notified).toEqual([]);
   });

   it("is refused for years that are too old or have not come", async () => {
      const admin = await addUser("admin", [RoleName.Member, RoleName.Admin]);
      await insertEvent({ title: "Gammel", description: "", createdBy: admin, startDate: `${lastYear - 1}-06-01` });
      await expect(publish("admin", lastYear - 1)).rejects.toMatchObject({ status: 400 });
      await expect(publish("admin", lastYear + 2)).rejects.toMatchObject({ status: 400 });
   });
});

describe("publishing the recap of last year on New Year's Day", () => {
   it("happens once, from 9 in Norway, and notifies all members", async () => {
      const kari = await addUser("kari", [RoleName.Member]);
      await addUser("admin", [RoleName.Member, RoleName.Admin]);
      await addUser("fremmed", []);

      await publishLastYearsRecap(new Date("2027-01-01T07:59:00Z"));
      expect(notified).toEqual([]);
      await publishLastYearsRecap(new Date("2027-01-01T08:00:00Z"));
      expect(notified.sort()).toEqual(["admin", "kari"]);
      expect(await getRecentActivity(kari)).toMatchObject([{ type: "recap", id: 2026 }]);

      await publishLastYearsRecap(new Date("2027-01-01T08:10:00Z"));
      expect(notified).toHaveLength(2);
   });

   it("catches up in the evening, but not at night or the next day", async () => {
      await addUser("kari", [RoleName.Member]);
      await publishLastYearsRecap(new Date("2027-01-01T20:00:00Z"));
      await publishLastYearsRecap(new Date("2027-01-02T08:00:00Z"));
      expect(notified).toEqual([]);
      await publishLastYearsRecap(new Date("2027-01-01T19:59:00Z"));
      expect(notified).toEqual(["kari"]);
   });

   it("does not notify again when an admin has already published it", async () => {
      await addUser("kari", [RoleName.Member]);
      await insertPublishedRecap(2026);
      await publishLastYearsRecap(new Date("2027-01-01T08:00:00Z"));
      expect(notified).toEqual([]);
   });

   it("tries again when the push service is temporarily down", async () => {
      await addUser("kari", [RoleName.Member]);
      server.use(
         http.post("https://push.example.com/:name", () => new HttpResponse(null, { status: 503 }), { once: true })
      );
      await publishLastYearsRecap(new Date("2027-01-01T08:00:00Z"), [0]);
      expect(notified).toEqual(["kari"]);
   });
});

describe("access to a recap", () => {
   it("is refused for users that are not members", async () => {
      await addUser("fremmed", []);
      await expect(load("fremmed", lastYear)).rejects.toMatchObject({ status: 403 });
   });

   it("is not found for a year that hasn't come", async () => {
      await addUser("kari", [RoleName.Member]);
      await expect(load("kari", lastYear + 2)).rejects.toMatchObject({ status: 404 });
   });
});

describe("years to choose from", () => {
   it("goes back to the first event, including years without any", async () => {
      const kari = await addUser("kari", [RoleName.Member]);
      await insertEvent({ title: "Først", description: "", createdBy: kari, startDate: "2022-06-01" });
      expect(await getRecapYears(await getUser(kari), "2026-06-01")).toEqual([2025, 2024, 2023, 2022]);
   });

   it("has last year when there are no events", async () => {
      const kari = await addUser("kari", [RoleName.Member]);
      expect(await getRecapYears(await getUser(kari), "2026-06-01")).toEqual([2025]);
   });

   it("has the current year for members when it is published, and for admins from November", async () => {
      const kari = await getUser(await addUser("kari", [RoleName.Member]));
      const admin = await getUser(await addUser("admin", [RoleName.Member, RoleName.Admin]));
      expect(await getRecapYears(admin, "2026-10-31")).toEqual([2025]);
      expect(await getRecapYears(admin, "2026-11-01")).toEqual([2026]);
      expect(await getRecapYears(kari, "2026-12-31")).toEqual([2025]);

      await insertPublishedRecap(2026);
      expect(await getRecapYears(kari, "2026-12-31")).toEqual([2026]);
   });
});
