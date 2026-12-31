import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "db/config.server";
import { cloudinaryImage, gataReport, messages, poll, role, userRoles } from "db/schema";
import { ReportType } from "~/types/GataReport.type";
import { RoleName } from "~/utils/roleUtils";

import {
   getEventAnswers,
   getEventsWithoutDate,
   getPastEvents,
   getRecentActivity,
   getUpcomingEvents,
} from "./eventOverview";
import {
   deleteEvent,
   deleteEventCloudinaryImage,
   insertAzureBlob,
   insertEvent,
   insertEventMessage,
   insertImageLike,
   insertNewPoll,
   updateIsUserParticipating,
   updateIsUserUnsubscribed,
} from "./gataEvent";
import { deleteReport } from "./report";
import { insertOrUpdateExternalUser, insertUser } from "./user";

const today = "2026-06-15";

const createUser = async (name: string) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   return insertUser(name, RoleName.Member);
};

const createAdmin = async (name: string) => {
   const userId = await createUser(name);
   const [adminRole] = await db.select().from(role).where(eq(role.roleName, RoleName.Admin));
   await db.insert(userRoles).values({ usersId: userId, roleId: adminRole.id });
   return userId;
};

const createEvent = (createdBy: string, title: string, values: Partial<Parameters<typeof insertEvent>[0]> = {}) =>
   insertEvent({ title, description: "", createdBy, ...values });

const createPost = async (eventId: number, userId: string, message: string, dateTime: string) => {
   const messageId = await insertEventMessage(eventId, userId, message);
   await db.update(messages).set({ dateTime }).where(eq(messages.id, messageId));
   return messageId;
};

const createPoll = async (eventId: number, name: string, createdAt: string | null) => {
   await insertNewPoll(
      eventId,
      { name, type: "text", canSelectMultiple: false, canAddSuggestions: false, isAnonymous: false },
      ["Ja", "Nei"]
   );
   await db.update(poll).set({ createdAt }).where(eq(poll.name, name));
};

const uploadImages = async (eventId: number, cloudIds: string[], uploadedAt?: string | null, type = "image/jpeg") => {
   await insertAzureBlob(
      eventId,
      cloudIds.map((cloudId) => ({ cloudId, cloudUrl: `/${cloudId}`, width: 1, height: 1, type, uploadedAt }))
   );
};

const createReport = async (type: ReportType, title: string, createdDate: string, lastModifiedDate = createdDate) => {
   const [{ id }] = await db
      .insert(gataReport)
      .values({ type, title, createdDate, lastModifiedDate, lastModifiedBy: "kari" })
      .returning();
   return id;
};

const titles = (events: { title: string }[]) => events.map((event) => event.title);

it("splits events into upcoming, without date and past", async () => {
   const userId = await createUser("kari");
   await createEvent(userId, "I går", { startDate: "2026-06-14" });
   await createEvent(userId, "I fjor", { startDate: "2025-06-15" });
   await createEvent(userId, "Neste år", { startDate: "2027-01-01" });
   await createEvent(userId, "I dag uten tid", { startDate: today });
   await createEvent(userId, "I dag kl. 18", { startDate: today, startTime: "18:00" });
   await createEvent(userId, "I dag kl. 09", { startDate: today, startTime: "09:00" });
   await createEvent(userId, "En gang");

   expect(titles(await getUpcomingEvents(userId, today))).toEqual([
      "I dag kl. 09",
      "I dag kl. 18",
      "I dag uten tid",
      "Neste år",
   ]);
   expect(titles(await getEventsWithoutDate(userId))).toEqual(["En gang"]);
   expect(titles(await getPastEvents(userId, today))).toEqual(["I går", "I fjor"]);
});

describe("events that are hidden or deleted", () => {
   const createEverywhere = async (createdBy: string, visibility: "everyone" | "event-organizers") => {
      const upcoming = await createEvent(createdBy, "Kommende", { startDate: "2026-07-01", visibility });
      const withoutDate = await createEvent(createdBy, "Uten dato", { visibility });
      const past = await createEvent(createdBy, "Tidligere", { startDate: "2026-01-01", visibility });
      await createPost(past, createdBy, "Hei", "2026-06-01 10:00:00");
      await createPoll(past, "Hva?", "2026-06-01 11:00:00");
      await uploadImages(past, ["bilde"], "2026-06-01 12:00:00");
      return [upcoming, withoutDate, past];
   };

   const countVisible = async (userId: string) => ({
      upcoming: (await getUpcomingEvents(userId, today)).length,
      withoutDate: (await getEventsWithoutDate(userId)).length,
      past: (await getPastEvents(userId, today)).length,
      activity: (await getRecentActivity(userId)).length,
   });
   const everything = { upcoming: 1, withoutDate: 1, past: 1, activity: 3 };
   const nothing = { upcoming: 0, withoutDate: 0, past: 0, activity: 0 };

   it("shows events only visible to organizers to the organizer and admins, and no one else", async () => {
      const organizerId = await createUser("kari");
      const otherId = await createUser("ola");
      const adminId = await createAdmin("admin");
      await createEverywhere(organizerId, "event-organizers");

      expect(await countVisible(organizerId)).toEqual(everything);
      expect(await countVisible(adminId)).toEqual(everything);
      expect(await countVisible(otherId)).toEqual(nothing);
   });

   it("leaves out an event and its activity when it is deleted", async () => {
      const userId = await createUser("kari");
      const eventIds = await createEverywhere(userId, "everyone");
      expect(await countVisible(userId)).toEqual(everything);

      for (const eventId of eventIds) await deleteEvent(eventId);
      expect(await countVisible(userId)).toEqual(nothing);
   });
});

describe("getPastEvents cover", () => {
   const getCover = async (userId: string) => (await getPastEvents(userId, today))[0].coverUrl;

   it("is the image with most hearts, and never a video or a deleted image", async () => {
      const kari = await createUser("kari");
      const ola = await createUser("ola");
      const eventId = await createEvent(kari, "Hyttetur", { startDate: "2026-01-01" });
      expect(await getCover(kari)).toBeNull();

      await uploadImages(eventId, ["video"], undefined, "video/mp4");
      await insertImageLike(kari, "video", "heart");
      await insertImageLike(ola, "video", "heart");
      expect(await getCover(kari)).toBeNull();

      await uploadImages(eventId, ["first", "thumbs", "loved"]);
      await insertImageLike(kari, "thumbs", "thumbsUp");
      await insertImageLike(ola, "thumbs", "thumbsUp");
      expect(await getCover(kari)).toBe("/first");

      await insertImageLike(kari, "loved", "heart");
      expect(await getCover(kari)).toBe("/loved");

      await deleteEventCloudinaryImage("loved");
      expect(await getCover(kari)).toBe("/first");
   });

   it("belongs to its own event", async () => {
      const userId = await createUser("kari");
      const newest = await createEvent(userId, "Nyest", { startDate: "2026-02-01" });
      const oldest = await createEvent(userId, "Eldst", { startDate: "2026-01-01" });
      await uploadImages(oldest, ["oldest"]);
      await uploadImages(newest, ["newest"]);

      expect((await getPastEvents(userId, today)).map((event) => event.coverUrl)).toEqual(["/newest", "/oldest"]);
   });
});

describe("getRecentActivity", () => {
   it("mixes posts, polls and photos from all events, newest first", async () => {
      const userId = await createUser("kari");
      const trip = await createEvent(userId, "Hyttetur");
      const party = await createEvent(userId, "Sommerfest");
      await createPost(trip, userId, "Eldst", "2026-06-01 10:00:00");
      await createPoll(party, "Hva skal vi spise?", "2026-06-02 10:00:00");
      await uploadImages(trip, ["a"], "2026-06-03 10:00:00");
      await createPost(party, userId, "Nyest", "2026-06-04 10:00:00");

      const activity = await getRecentActivity(userId);
      expect(activity).toMatchObject([
         { type: "post", eventId: party, eventTitle: "Sommerfest", message: "Nyest", user: { name: "kari" } },
         { type: "photos", eventId: trip, numberOfPhotos: 1, thumbnails: [{ cloudId: "a" }] },
         { type: "poll", eventId: party, name: "Hva skal vi spise?" },
         { type: "post", eventId: trip, eventTitle: "Hyttetur", message: "Eldst" },
      ]);
      expect(await getRecentActivity(userId, 2)).toEqual(activity.slice(0, 2));
   });

   it("has news and documents among the events, without deleted ones", async () => {
      const userId = await createUser("kari");
      const eventId = await createEvent(userId, "Hyttetur");
      await createReport(ReportType.NEWS, "Eldst nyhet", "2026-06-01 10:00:00");
      await createPost(eventId, userId, "Hei", "2026-06-02 10:00:00");
      await createReport(ReportType.DOCUMENT, "Vedtekter", "2026-06-03 10:00:00");
      await createReport(ReportType.NEWS, "Nyest nyhet", "2026-06-04 10:00:00");
      await deleteReport(await createReport(ReportType.NEWS, "Slettet", "2026-06-05 10:00:00"));
      await deleteReport(await createReport(ReportType.DOCUMENT, "Slettet", "2026-06-05 10:00:00"));

      const activity = await getRecentActivity(userId);
      expect(activity).toMatchObject([
         { type: "news", title: "Nyest nyhet" },
         { type: "document", title: "Vedtekter" },
         { type: "post", message: "Hei" },
         { type: "news", title: "Eldst nyhet" },
      ]);
   });

   it("moves a document up when it changes, but not news", async () => {
      const userId = await createUser("kari");
      await createReport(ReportType.NEWS, "Nyhet", "2026-06-01 10:00:00", "2026-06-09 10:00:00");
      await createReport(ReportType.DOCUMENT, "Endret", "2026-01-01 10:00:00", "2026-06-03 10:00:00");
      // 23:30 the same day, and 00:30 the next day in Norway
      await createReport(ReportType.DOCUMENT, "Samme dag", "2026-06-04 10:00:00", "2026-06-04 21:30:00");
      await createReport(ReportType.DOCUMENT, "Neste dag", "2026-06-04 10:00:00", "2026-06-04 22:30:00");

      expect(await getRecentActivity(userId)).toMatchObject([
         { title: "Neste dag", isNew: false },
         { title: "Samme dag", isNew: true },
         { title: "Endret", isNew: false, dateTime: "2026-06-03 10:00:00" },
         { title: "Nyhet", dateTime: "2026-06-01 10:00:00" },
      ]);
   });

   it("groups photos by event and day, without deleted ones", async () => {
      const userId = await createUser("kari");
      const trip = await createEvent(userId, "Hyttetur");
      const party = await createEvent(userId, "Sommerfest");
      await uploadImages(trip, ["a", "b", "c"], "2026-06-01 10:00:00");
      await uploadImages(trip, ["d", "e", "f"], "2026-06-01 12:00:00");
      await uploadImages(trip, ["g"], "2026-06-02 10:00:00");
      await uploadImages(party, ["h"], "2026-06-01 11:00:00");
      await deleteEventCloudinaryImage("f");

      const activity = await getRecentActivity(userId);
      expect(activity).toMatchObject([
         { eventId: trip, dateTime: "2026-06-02 10:00:00", numberOfPhotos: 1 },
         { eventId: trip, dateTime: "2026-06-01 12:00:00", numberOfPhotos: 5 },
         { eventId: party, dateTime: "2026-06-01 11:00:00", numberOfPhotos: 1 },
      ]);
      const thumbnails = activity.map((item) =>
         item.type === "photos" ? item.thumbnails.map((thumbnail) => thumbnail.cloudId) : undefined
      );
      expect(thumbnails).toEqual([["g"], ["e", "d", "c", "b"], ["h"]]);
   });

   it("dates new polls and photos, and leaves out those from before they had a date", async () => {
      const userId = await createUser("kari");
      const eventId = await createEvent(userId, "Hyttetur");
      await createPoll(eventId, "Gammel", null);
      await uploadImages(eventId, ["old"]);
      await db.update(cloudinaryImage).set({ uploadedAt: null });
      expect(await getRecentActivity(userId)).toEqual([]);

      await uploadImages(eventId, ["new"]);
      await insertNewPoll(
         eventId,
         { name: "Ny", type: "text", canSelectMultiple: false, canAddSuggestions: false, isAnonymous: false },
         ["Ja", "Nei"]
      );
      const activity = await getRecentActivity(userId);
      expect(activity.map((item) => item.type).sort()).toEqual(["photos", "poll"]);
      for (const { dateTime } of activity) {
         expect(Math.abs(Date.now() - new Date(dateTime + "Z").valueOf())).toBeLessThan(60_000);
      }
   });
});

it("only counts members who have answered", async () => {
   const kari = await createUser("kari");
   const ola = await createUser("ola");
   const per = await createUser("per");
   const eventId = await createEvent(kari, "Hyttetur");
   await updateIsUserParticipating(eventId, ola, false, null);
   await updateIsUserParticipating(eventId, kari, true, null);
   await updateIsUserUnsubscribed(eventId, per, true);

   expect(await getEventAnswers(eventId)).toMatchObject([
      { id: kari, name: "kari", isParticipating: true },
      { id: ola, name: "ola", isParticipating: false },
   ]);
});
