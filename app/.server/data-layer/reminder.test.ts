import { createDecipheriv, createECDH, hkdfSync, randomBytes, type ECDH } from "node:crypto";

import { eq } from "drizzle-orm";
import { http, HttpResponse, passthrough } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";

import { db } from "db/config.server";
import { poll, pushSubscriptions, userRoles } from "db/schema";
import { RoleName } from "~/utils/roleUtils";

import { sendDailyReminders } from "./reminder";
import {
   deleteEvent,
   deleteEventCloudinaryImage,
   insertAzureBlob,
   insertEvent,
   insertNewPoll,
   insertPollVote,
   updateEvent,
   updateIsUserParticipating,
   updateIsUserUnsubscribed,
   updatePoll,
} from "../db/gataEvent";
import { insertPushSubscription } from "../db/pushSubscriptions";
import { insertOrUpdateExternalUser, insertUser, updateUser } from "../db/user";

type Device = { name: string; keys: ECDH; auth: Buffer };
type Push = { to: string; body: string; url: string };

const PUSH_URL = "https://push.example.com/:id";

const devices = new Map<string, Device>();
let pushes: Push[] = [];
let timesToLive: number[] = [];

/** Reads the message like a browser does, see RFC 8291 */
const decrypt = ({ keys, auth }: Device, message: Buffer) => {
   const salt = message.subarray(0, 16);
   const serverKey = message.subarray(21, 21 + message[20]);
   const encrypted = message.subarray(21 + message[20]);
   const info = Buffer.concat([Buffer.from("WebPush: info\0"), keys.getPublicKey(), serverKey]);
   const secret = Buffer.from(hkdfSync("sha256", keys.computeSecret(serverKey), auth, info, 32));
   const key = Buffer.from(hkdfSync("sha256", secret, salt, "Content-Encoding: aes128gcm\0", 16));
   const nonce = Buffer.from(hkdfSync("sha256", secret, salt, "Content-Encoding: nonce\0", 12));
   const decipher = createDecipheriv("aes-128-gcm", key, nonce);
   decipher.setAuthTag(encrypted.subarray(-16));
   const text = Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]).toString();
   return JSON.parse(text.slice(0, text.lastIndexOf("}") + 1)) as { body: string; data: { url: string } };
};

const server = setupServer(
   http.post(PUSH_URL, async ({ request, params }) => {
      const device = devices.get(params.id as string);
      if (!device) return new HttpResponse(null, { status: 404 });
      const { body, data } = decrypt(device, Buffer.from(await request.arrayBuffer()));
      timesToLive.push(Number(request.headers.get("TTL")));
      pushes.push({ to: device.name, body, url: data.url });
      return new HttpResponse(null, { status: 201 });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   vi.stubEnv("PWA_PUBLIC_KEY", publicKey);
   vi.stubEnv("PWA_PRIVATE_KEY", privateKey);
   server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
   server.resetHandlers();
   devices.clear();
   pushes = [];
   timesToLive = [];
});
afterAll(() => {
   server.close();
   vi.unstubAllEnvs();
});

const createUser = async (name: string, roleName = RoleName.Member) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name, roleName);
   const id = crypto.randomUUID();
   const device = { name, keys: createECDH("prime256v1"), auth: randomBytes(16) };
   const p256dh = device.keys.generateKeys("base64url");
   devices.set(id, device);
   const endpoint = `https://push.example.com/${id}`;
   await insertPushSubscription(userId, endpoint, {
      endpoint,
      keys: { p256dh, auth: device.auth.toString("base64url") },
   });
   return userId;
};

/** Published long ago, unless the test runs it on a date */
const createEvent = (createdBy: string, values: Partial<Parameters<typeof insertEvent>[0]> = {}) =>
   insertEvent({
      title: "Hyttetur",
      description: "",
      createdBy,
      ...(vi.isFakeTimers() ? {} : { publishedAt: noon("2026-01-01") }),
      ...values,
   });

const createPoll = async (eventId: number, createdAt: Date | null) => {
   await insertNewPoll(
      eventId,
      { name: "Mat", type: "text", canSelectMultiple: false, canAddSuggestions: false, isAnonymous: false },
      ["Pizza", "Taco"]
   );
   await db.update(poll).set({ createdAt });
   const { pollOptions, ...created } = (await db.query.poll.findFirst({ with: { pollOptions: true } }))!;
   return { pollId: created.id, optionId: pollOptions[0].id };
};

/** 12:00 in Norway in the summer */
const noon = (date: string) => new Date(`${date}T10:00:00Z`);

/** Runs something as if it happened at noon on the date */
const onDate = async <T>(date: string, action: () => Promise<T>) => {
   vi.useFakeTimers({ toFake: ["Date"], now: noon(date) });
   try {
      return await action();
   } finally {
      vi.useRealTimers();
   }
};

/** @returns who got a reminder on each of the days, leaving out days without any */
const sendOnDays = async (from: string, days: number) => {
   const result: Record<string, string[]> = {};
   for (let i = 0; i < days; i++) {
      const now = noon(from);
      now.setUTCDate(now.getUTCDate() + i);
      pushes = [];
      await sendDailyReminders(now);
      if (pushes.length) result[now.toISOString().slice(0, 10)] = pushes.map((push) => push.to).sort();
   }
   return result;
};

describe("when the reminders are sent", () => {
   it.each([
      ["summer", "2026-06-15T07:59:00Z", "2026-06-15T08:00:00Z", "2026-06-16"],
      ["winter", "2026-01-15T08:59:00Z", "2026-01-15T09:00:00Z", "2026-01-16"],
   ])("sends them from 10 in Norway in the %s", async (_, before, after, startDate) => {
      const kari = await createUser("kari");
      const eventId = await createEvent(kari, { startDate });
      await updateIsUserParticipating(eventId, kari, true, null);

      await sendDailyReminders(new Date(before));
      expect(pushes).toEqual([]);
      await sendDailyReminders(new Date(after));
      expect(pushes).toHaveLength(1);
   });

   it("catches up in the evening, but not at night", async () => {
      const kari = await createUser("kari");
      const eventId = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(eventId, kari, true, null);

      await sendDailyReminders(new Date("2026-06-15T19:00:00Z"));
      expect(pushes).toEqual([]);
      await sendDailyReminders(new Date("2026-06-15T18:59:00Z"));
      expect(pushes).toHaveLength(1);
   });

   it("sends them once, even if the job runs again the same day", async () => {
      const kari = await createUser("kari");
      const eventId = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(eventId, kari, true, null);

      await Promise.all([sendDailyReminders(noon("2026-06-15")), sendDailyReminders(noon("2026-06-15"))]);
      await sendDailyReminders(new Date("2026-06-15T15:00:00Z"));
      expect(pushes).toHaveLength(1);
   });
});

describe("delivery", () => {
   const createReminder = async () => {
      const kari = await createUser("kari");
      const eventId = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(eventId, kari, true, null);
   };
   const failTimes = (times: number, respond: () => Response) => {
      let attempts = 0;
      // Without a response, the request goes on to the handler that delivers it
      server.use(http.post(PUSH_URL, () => (++attempts <= times ? respond() : undefined)));
      return () => attempts;
   };

   it.each([
      ["the morning", "2026-06-15T08:00:00Z", 14 * 3600],
      ["the evening", "2026-06-15T18:30:15Z", 3.5 * 3600 - 15],
   ])("expires at midnight in Norway when sent in %s", async (_, now, expected) => {
      await createReminder();
      await sendDailyReminders(new Date(now));
      expect(timesToLive).toHaveLength(1);
      expect(timesToLive[0]).toBeLessThanOrEqual(expected);
      expect(timesToLive[0]).toBeGreaterThan(expected - 5);
   });

   it.each([429, 503])("tries again when the push service answers %i", async (status) => {
      await createReminder();
      const getAttempts = failTimes(2, () => new HttpResponse(null, { status }));
      await sendDailyReminders(noon("2026-06-15"), [1, 1]);
      expect(getAttempts()).toBe(3);
      expect(pushes).toHaveLength(1);
   });

   it("tries again when the push service can't be reached", async () => {
      await createReminder();
      // Nothing listens on port 1
      const endpoint = "https://127.0.0.1:1/push";
      const [{ subscription }] = await db.select().from(pushSubscriptions);
      await db.update(pushSubscriptions).set({ subscription: { ...(subscription as object), endpoint } });
      let attempts = 0;
      server.use(
         http.post(endpoint, () => {
            attempts++;
            return passthrough();
         })
      );
      await expect(sendDailyReminders(noon("2026-06-15"), [1, 1])).rejects.toThrow("1 reminders could not be sent");
      expect(attempts).toBe(3);
   });

   it("fails when it still doesn't work, but sends to everyone else", async () => {
      await createReminder();
      const ola = await createUser("ola");
      const [{ id: eventId }] = await db.query.gataEvent.findMany();
      await updateIsUserParticipating(eventId, ola, true, null);
      const [olaId] = [...devices].find(([, device]) => device.name === "ola")!;
      server.use(http.post(`https://push.example.com/${olaId}`, () => new HttpResponse(null, { status: 503 })));

      await expect(sendDailyReminders(noon("2026-06-15"), [1])).rejects.toThrow("1 reminders could not be sent");
      expect(pushes.map((push) => push.to)).toEqual(["kari"]);
   });

   it("doesn't try again when the message may have been accepted", async () => {
      await createReminder();
      const getAttempts = failTimes(1, () => HttpResponse.error());
      await expect(sendDailyReminders(noon("2026-06-15"), [1, 1])).rejects.toThrow("1 reminders could not be sent");
      await sendDailyReminders(new Date("2026-06-15T10:10:00Z"), []);
      expect(getAttempts()).toBe(1);
      expect(pushes).toEqual([]);
   });

   it("sends all kinds of reminders once after an outage, and only counts those that were delivered", async () => {
      const kari = await createUser("kari");
      const tomorrow = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(tomorrow, kari, true, null);
      await createEvent(kari, { startDate: "2026-06-29" });
      const withPoll = await createEvent(kari);
      await createPoll(withPoll, noon("2026-06-01"));
      failTimes(6, () => new HttpResponse(null, { status: 503 }));

      await expect(sendDailyReminders(new Date("2026-06-15T08:00:00Z"), [])).rejects.toThrow("3 reminders");
      await expect(sendDailyReminders(new Date("2026-06-15T08:10:00Z"), [])).rejects.toThrow("3 reminders");
      expect(pushes).toEqual([]);

      await sendDailyReminders(new Date("2026-06-15T08:20:00Z"), []);
      await sendDailyReminders(new Date("2026-06-15T08:30:00Z"), []);
      expect(pushes.map((push) => push.url).sort()).toEqual(
         [`/event/${tomorrow}`, `/event/${tomorrow + 1}`, `/event/${withPoll}/polls`].sort()
      );
      // The second and last vote reminder is still left
      await sendDailyReminders(noon("2026-06-20"), []);
      expect(pushes.filter((push) => push.url.endsWith("/polls"))).toHaveLength(2);
   });

   it("doesn't send again when one of the member's devices got it", async () => {
      await createReminder();
      const [{ userId, subscription }] = await db.select().from(pushSubscriptions);
      const endpoint = "https://push.example.com/broken";
      await insertPushSubscription(userId, endpoint, { ...(subscription as object), endpoint });
      server.use(http.post(endpoint, () => new HttpResponse(null, { status: 503 })));

      await expect(sendDailyReminders(noon("2026-06-15"), [])).rejects.toThrow("1 reminders could not be sent");
      await sendDailyReminders(new Date("2026-06-15T10:10:00Z"), []);
      expect(pushes).toHaveLength(1);
   });
});

describe("events", () => {
   it("reminds participants the day before", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      await createUser("per");
      const eventId = await createEvent(kari, { startDate: "2026-06-16", startTime: "18:00" });
      await updateIsUserParticipating(eventId, kari, true, null);
      await updateIsUserParticipating(eventId, ola, false, null);

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toEqual([{ to: "kari", body: "⏰ I morgen kl. 18:00: Hyttetur", url: `/event/${eventId}` }]);
   });

   it("reminds members who haven't answered 7 and 14 days after the date was announced, and 14 and 2 days before", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      await createUser("per");
      const eventId = await createEvent(kari, { dateAnnouncedAt: noon("2026-06-01"), startDate: "2026-07-20" });
      await updateIsUserParticipating(eventId, kari, true, null);
      await updateIsUserParticipating(eventId, ola, false, null);

      expect(await sendOnDays("2026-06-01", 55)).toEqual({
         "2026-06-08": ["per"],
         "2026-06-15": ["per"],
         "2026-07-06": ["per"],
         "2026-07-18": ["per"],
         "2026-07-19": ["kari"],
      });
   });

   it.each([
      ["published", { visibility: "event-organizers", startDate: "2026-07-20" }, { visibility: "everyone" }],
      ["given a date", { visibility: "everyone", startDate: null }, { startDate: "2026-07-20" }],
      [
         "given a date and published",
         { visibility: "event-organizers", startDate: null },
         { visibility: "everyone", startDate: "2026-07-20" },
      ],
   ] as const)("counts the 7 and 14 days from when the event is %s", async (_, before, after) => {
      const kari = await createUser("kari");
      await createUser("ola");
      const eventId = await onDate("2026-06-01", () => createEvent(kari, before));
      await updateIsUserParticipating(eventId, kari, false, null);
      expect(await sendOnDays("2026-06-01", 19)).toEqual({});

      await onDate("2026-06-20", () => updateEvent(eventId, after));
      // Other changes don't start the count again
      await onDate("2026-06-22", () => updateEvent(eventId, { title: "Fjelltur", startDate: "2026-07-21" }));
      expect(await sendOnDays("2026-06-20", 35)).toEqual({
         "2026-06-27": ["ola"],
         "2026-07-04": ["ola"],
         "2026-07-07": ["ola"],
         "2026-07-19": ["ola"],
      });
   });

   it("doesn't ask for an answer while the event has no date", async () => {
      const kari = await createUser("kari");
      const eventId = await onDate("2026-06-01", () => createEvent(kari, { startDate: "2026-07-20" }));
      await onDate("2026-06-02", () => updateEvent(eventId, { startDate: null }));
      expect(await sendOnDays("2026-06-02", 60)).toEqual({});
   });

   it("only asks for an answer 14 and 2 days before when it's unknown when the date was announced", async () => {
      await createEvent(await createUser("kari"), { dateAnnouncedAt: null, startDate: "2026-07-20" });
      expect(await sendOnDays("2026-06-01", 55)).toEqual({ "2026-07-06": ["kari"], "2026-07-18": ["kari"] });
   });

   it("doesn't ask for an answer when the event is over", async () => {
      await createEvent(await createUser("kari"), { dateAnnouncedAt: noon("2026-06-01"), startDate: "2026-06-12" });
      expect(await sendOnDays("2026-06-01", 20)).toEqual({ "2026-06-08": ["kari"], "2026-06-10": ["kari"] });
   });

   it("asks for an answer when the date is announced a few days before", async () => {
      await createEvent(await createUser("kari"), { dateAnnouncedAt: noon("2026-06-01"), startDate: "2026-06-05" });
      expect(await sendOnDays("2026-06-01", 20)).toEqual({ "2026-06-03": ["kari"] });
   });

   it.each(["2026-06-15", "2026-06-03"])(
      "doesn't ask for an answer the day the date is announced, for an event on %s",
      async (startDate) => {
         const kari = await createUser("kari");
         await onDate("2026-06-01", () => createEvent(kari, { startDate }));
         await sendDailyReminders(noon("2026-06-01"));
         expect(pushes).toEqual([]);
      }
   );

   it("asks for an answer once when it's both 14 days after the date was announced and 14 days before", async () => {
      const eventId = await createEvent(await createUser("kari"), {
         dateAnnouncedAt: noon("2026-06-01"),
         startDate: "2026-06-29",
      });

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toEqual([
         { to: "kari", body: "⏰ Om 14 dager: Hyttetur. Si i fra om du kommer 🎉", url: `/event/${eventId}` },
      ]);
   });

   it("asks for an answer at most four times when the event is moved", async () => {
      const eventId = await createEvent(await createUser("kari"), {
         dateAnnouncedAt: noon("2026-06-01"),
         startDate: "2026-07-20",
      });
      expect(Object.keys(await sendOnDays("2026-06-01", 48))).toHaveLength(4);

      await updateEvent(eventId, { startDate: "2026-08-20" });
      expect(await sendOnDays("2026-07-19", 40)).toEqual({});
   });

   it("reminds participants again when the event is moved", async () => {
      const kari = await createUser("kari");
      const eventId = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(eventId, kari, true, null);
      await sendDailyReminders(noon("2026-06-15"));

      await updateEvent(eventId, { startDate: "2026-06-26" });
      expect(await sendOnDays("2026-06-16", 15)).toEqual({ "2026-06-25": ["kari"] });
   });

   it("reminds participants when the event is moved to tomorrow or they sign up later in the day", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      const eventId = await createEvent(kari, { startDate: "2026-06-25" });
      await updateIsUserParticipating(eventId, kari, true, null);
      await sendDailyReminders(new Date("2026-06-15T08:00:00Z"));
      expect(pushes).toEqual([]);

      await updateEvent(eventId, { startDate: "2026-06-16" });
      await sendDailyReminders(new Date("2026-06-15T09:10:00Z"));
      expect(pushes.map((push) => push.to)).toEqual(["kari"]);

      await updateIsUserParticipating(eventId, ola, true, null);
      await sendDailyReminders(new Date("2026-06-15T09:20:00Z"));
      await sendDailyReminders(new Date("2026-06-15T09:30:00Z"));
      expect(pushes.map((push) => push.to)).toEqual(["kari", "ola"]);
   });
});

describe("polls", () => {
   it("reminds members who haven't voted 2 days after the poll was created, and once more", async () => {
      const kari = await createUser("kari");
      await createUser("ola");
      const eventId = await createEvent(kari);
      const { pollId, optionId } = await createPoll(eventId, noon("2026-06-01"));
      await insertPollVote({ pollId, userId: kari, options: [optionId] });

      expect(await sendOnDays("2026-06-01", 30)).toEqual({ "2026-06-03": ["ola"], "2026-06-08": ["ola"] });
      expect(pushes).toEqual([]);
   });

   it("counts from when the event is published", async () => {
      const kari = await createUser("kari");
      await createUser("ola");
      const eventId = await onDate("2026-06-01", () => createEvent(kari, { visibility: "event-organizers" }));
      const { pollId, optionId } = await createPoll(eventId, noon("2026-06-01"));
      await insertPollVote({ pollId, userId: kari, options: [optionId] });

      await onDate("2026-06-20", () => updateEvent(eventId, { visibility: "everyone" }));
      // Other changes don't start the count again
      await onDate("2026-06-21", () => updateEvent(eventId, { title: "Fjelltur" }));
      expect(await sendOnDays("2026-06-20", 20)).toEqual({ "2026-06-22": ["ola"], "2026-06-27": ["ola"] });
   });

   it("counts from when the poll is made active again", async () => {
      const eventId = await createEvent(await createUser("kari"));
      const { pollId } = await createPoll(eventId, noon("2026-06-01"));
      await onDate("2026-06-02", () => updatePoll(pollId, { isActive: false }));

      await onDate("2026-06-20", () => updatePoll(pollId, { isActive: true }));
      // Other changes don't start the count again
      await onDate("2026-06-21", () => updatePoll(pollId, { name: "Middag", isActive: true }));
      expect(await sendOnDays("2026-06-20", 20)).toEqual({ "2026-06-22": ["kari"], "2026-06-27": ["kari"] });
   });

   it("leaves out members who can't attend the event", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      await createUser("per");
      const eventId = await createEvent(kari);
      await createPoll(eventId, noon("2026-06-01"));
      await updateIsUserParticipating(eventId, kari, true, null);
      await updateIsUserParticipating(eventId, ola, false, null);

      await sendDailyReminders(noon("2026-06-03"));
      expect(pushes.map((push) => push.to).sort()).toEqual(["kari", "per"]);
   });

   it("tells which poll it is and links to it", async () => {
      const eventId = await createEvent(await createUser("kari"));
      await createPoll(eventId, noon("2026-06-01"));

      await sendDailyReminders(noon("2026-06-03"));
      expect(pushes).toEqual([
         {
            to: "kari",
            body: "⏰ Du har ikke stemt i avstemningen Mat i arrangement Hyttetur",
            url: `/event/${eventId}/polls`,
         },
      ]);
   });

   it("stops when the poll is finished", async () => {
      const eventId = await createEvent(await createUser("kari"));
      const { pollId } = await createPoll(eventId, noon("2026-06-01"));
      await sendDailyReminders(noon("2026-06-03"));
      expect(pushes).toHaveLength(1);

      await updatePoll(pollId, { isActive: false });
      expect(await sendOnDays("2026-06-04", 10)).toEqual({});
   });

   it.each([
      ["a past event", noon("2026-06-01"), "2026-06-02", 0],
      ["an event today", noon("2026-06-01"), "2026-06-15", 1],
      ["an event without a date, when it's unknown how old the poll is", null, undefined, 0],
      ["an upcoming event, when it's unknown how old the poll is", null, "2026-08-01", 1],
   ])("handles a poll in %s", async (_, createdAt, startDate, expected) => {
      const eventId = await createEvent(await createUser("kari"), { startDate });
      await createPoll(eventId, createdAt);

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toHaveLength(expected);
   });
});

describe("memories", () => {
   const createMemory = async (
      attending: string[],
      startDate: string,
      values: Partial<Parameters<typeof insertEvent>[0]> = {},
      type = "image/jpeg"
   ) => {
      const eventId = await createEvent(attending[0], { startDate, ...values });
      for (const userId of attending) {
         await updateIsUserParticipating(eventId, userId, true, null);
      }
      const cloudId = `photo-${eventId}`;
      await insertAzureBlob(eventId, [{ cloudId, cloudUrl: `/${cloudId}`, width: 1, height: 1, type }]);
      return { eventId, cloudId };
   };

   it("opens the photos of the event, and is about the most recent one if there are several", async () => {
      const kari = await createUser("kari");
      await createMemory([kari], "2018-06-15", { title: "Sommerfest" });
      const { eventId } = await createMemory([kari], "2022-06-15", { title: "Julebord" });
      await createMemory([kari], "2020-06-15", { title: "Hyttetur" });

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toEqual([{ to: "kari", body: "4 år siden Julebord 📷", url: `/event/${eventId}/images` }]);
   });

   it("is only sent on the date the event started", async () => {
      const kari = await createUser("kari");
      await createMemory([kari], "2022-06-15", { endDate: "2022-06-17" });
      expect(await sendOnDays("2026-06-10", 10)).toEqual({ "2026-06-15": ["kari"] });
   });

   it("is sent at least six months apart to each member", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      for (const date of ["2020-06-15", "2022-06-16", "2020-12-14", "2022-12-15", "2024-12-16"]) {
         await createMemory([kari, ola], date);
      }
      // Ola starts later, and has six months of their own
      await updateUser(ola, { memoryNotifications: false });
      expect(await sendOnDays("2026-06-01", 20)).toEqual({ "2026-06-15": ["kari"] });
      await updateUser(ola, { memoryNotifications: true });
      expect(await sendOnDays("2026-06-21", 180)).toEqual({ "2026-12-14": ["ola"], "2026-12-15": ["kari"] });
   });

   it("is not about the same event two years in a row, or an event from last year", async () => {
      const kari = await createUser("kari");
      const first = await createMemory([kari], "2024-06-15");
      const second = await createMemory([kari], "2025-06-15");

      for (const year of [2025, 2026, 2027, 2028]) {
         await sendDailyReminders(noon(`${year}-06-15`));
      }
      expect(pushes.map((push) => push.url)).toEqual(
         [first, second, first].map(({ eventId }) => `/event/${eventId}/images`)
      );
   });

   it("is sent later the same day if the push service was down, without using up the limit", async () => {
      const kari = await createUser("kari");
      await createMemory([kari], "2022-06-15");
      server.use(http.post(PUSH_URL, () => new HttpResponse(null, { status: 503 }), { once: true }));

      await expect(sendDailyReminders(noon("2026-06-15"), [])).rejects.toThrow("1 reminders could not be sent");
      await sendDailyReminders(new Date("2026-06-15T10:10:00Z"), []);
      await sendDailyReminders(new Date("2026-06-15T10:20:00Z"), []);
      expect(pushes).toHaveLength(1);
   });

   it("can be turned off without turning off other reminders", async () => {
      const kari = await createUser("kari");
      await createMemory([kari], "2022-06-15");
      const tomorrow = await createEvent(kari, { startDate: "2026-06-16" });
      await updateIsUserParticipating(tomorrow, kari, true, null);
      await updateUser(kari, { memoryNotifications: false });

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toMatchObject([{ url: `/event/${tomorrow}` }]);
   });

   it("is only sent to those who attended", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      await createUser("ingrid");
      const { eventId } = await createMemory([kari], "2022-06-15");
      await updateIsUserParticipating(eventId, ola, false, null);

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toMatchObject([{ to: "kari" }]);
   });

   it("leaves out events that are deleted, hidden, without photos or turned off by the member", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      const deleted = await createMemory([kari, ola], "2024-06-15");
      await deleteEvent(deleted.eventId);
      const withDeletedPhoto = await createMemory([kari, ola], "2022-06-15");
      await deleteEventCloudinaryImage(withDeletedPhoto.cloudId);
      await createMemory([kari, ola], "2020-06-15", {}, "video/mp4");
      const hidden = await createMemory([kari, ola], "2018-06-15", { visibility: "event-organizers" });
      const turnedOff = await createMemory([kari, ola], "2016-06-15");
      await updateIsUserUnsubscribed(turnedOff.eventId, ola, true);

      await sendDailyReminders(noon("2026-06-15"));
      expect(pushes).toMatchObject([{ to: "kari", url: `/event/${hidden.eventId}/images` }]);
   });
});

describe("who gets reminders", () => {
   /** Everyone gets all three kinds of reminders on 2026-06-15, if they are allowed to */
   const createEverything = async (createdBy: string, userIds: string[], values: Parameters<typeof createEvent>[1]) => {
      const tomorrow = await createEvent(createdBy, { startDate: "2026-06-16", ...values });
      const unanswered = await createEvent(createdBy, { startDate: "2026-06-29", ...values });
      const withPoll = await createEvent(createdBy, values);
      await createPoll(withPoll, noon("2026-06-01"));
      for (const userId of userIds) {
         await updateIsUserParticipating(tomorrow, userId, true, null);
      }
      return [tomorrow, unanswered, withPoll];
   };

   const countReminders = async () => {
      await sendDailyReminders(noon("2026-06-15"));
      return Object.fromEntries(
         [...devices.values()].map(({ name }) => [name, pushes.filter((push) => push.to === name).length])
      );
   };

   it("leaves out members who have turned off notifications for the event", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      const eventIds = await createEverything(kari, [kari, ola], {});
      for (const eventId of eventIds) {
         await updateIsUserUnsubscribed(eventId, ola, true);
      }
      expect(await countReminders()).toEqual({ kari: 3, ola: 0 });
   });

   it("leaves out deleted events", async () => {
      const kari = await createUser("kari");
      const [tomorrow] = await createEverything(kari, [kari], {});
      await deleteEvent(tomorrow);
      expect(await countReminders()).toEqual({ kari: 2 });
   });

   it("only reminds organizers and admins about events that are hidden from others", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      const admin = await createUser("admin", RoleName.Admin);
      await createEverything(kari, [kari, ola, admin], { visibility: "event-organizers" });
      expect(await countReminders()).toEqual({ kari: 3, ola: 0, admin: 3 });
   });

   it("leaves out people who are no longer members", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      await createEverything(kari, [kari, ola], {});
      await db.delete(userRoles).where(eq(userRoles.usersId, ola));
      expect(await countReminders()).toEqual({ kari: 3, ola: 0 });
   });
});
