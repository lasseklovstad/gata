import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "db/config.server";
import { messages } from "db/schema";
import { RoleName } from "~/utils/roleUtils";

import {
   deleteEvent,
   deleteEventCloudinaryImage,
   insertAzureBlob,
   insertEvent,
   insertEventMessage,
   insertEventMessageReply,
   insertImageLike,
   updateIsUserParticipating,
} from "./gataEvent";
import { insertOrUpdateExternalUser, insertUser } from "./user";
import { getRecap } from "./yearlyRecap";

const today = "2026-12-15";

const createUser = async (name: string) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   return insertUser(name, RoleName.Member);
};

const createEvent = (createdBy: string, title: string, values: Partial<Parameters<typeof insertEvent>[0]> = {}) =>
   insertEvent({ title, description: "", createdBy, startDate: "2026-06-01", ...values });

const setDate = (messageId: number, dateTime: string) =>
   db
      .update(messages)
      .set({ dateTime: new Date(dateTime) })
      .where(eq(messages.id, messageId));

const createPost = async (eventId: number, userId: string, dateTime = "2026-06-01T10:00:00Z") => {
   const messageId = await insertEventMessage(eventId, userId, "Hei");
   await setDate(messageId, dateTime);
   return messageId;
};

const createReply = async (messageId: number, userId: string, dateTime = "2026-06-01T10:00:00Z") =>
   setDate(await insertEventMessageReply(userId, messageId, "Hei igjen"), dateTime);

const uploadImages = (eventId: number, cloudIds: string[], type = "image/jpeg") =>
   insertAzureBlob(
      eventId,
      cloudIds.map((cloudId) => ({ cloudId, cloudUrl: `/${cloudId}`, width: 1, height: 1, type }))
   );

const nothing = { events: [], numberOfPhotos: 0, numberOfMessages: 0, photos: [], activeMembers: [] };

it("is empty for a year without activity", async () => {
   await createEvent(await createUser("kari"), "Sommerfest");
   expect(await getRecap(2025, today)).toEqual(nothing);
});

it("has the events held during the year in order, with how many said they would come", async () => {
   const kari = await createUser("kari");
   const ola = await createUser("ola");
   await createEvent(kari, "Nyttårsaften i fjor", { startDate: "2025-12-31" });
   await createEvent(kari, "I dag", { startDate: today });
   const newYear = await createEvent(kari, "Første nyttårsdag", { startDate: "2026-01-01" });
   await createEvent(kari, "I morgen", { startDate: "2026-12-16" });
   await createEvent(kari, "Uten dato", { startDate: null });
   await updateIsUserParticipating(newYear, kari, true, null);
   await updateIsUserParticipating(newYear, ola, false, null);

   expect((await getRecap(2026, today)).events).toMatchObject([
      { title: "Første nyttårsdag", numberOfAttending: 1 },
      { title: "I dag", numberOfAttending: 0 },
   ]);
   // Everything has happened when members look back later
   const titles = (await getRecap(2026, "2028-01-01")).events.map((event) => event.title);
   expect(titles).toEqual(["Første nyttårsdag", "I dag", "I morgen"]);
});

describe("events that are hidden or deleted", () => {
   const createEventWithEverything = async (userId: string, visibility: "everyone" | "event-organizers") => {
      const eventId = await createEvent(userId, "Hyttetur", { visibility });
      await updateIsUserParticipating(eventId, userId, true, null);
      await createReply(await createPost(eventId, userId), userId);
      await uploadImages(eventId, ["bilde"]);
      await insertImageLike(userId, "bilde", "heart");
      return eventId;
   };

   it("leaves out everything from an event when it is deleted", async () => {
      const kari = await createUser("kari");
      const eventId = await createEventWithEverything(kari, "everyone");
      expect(await getRecap(2026, today)).toMatchObject({
         events: [{ id: eventId }],
         numberOfPhotos: 1,
         numberOfMessages: 2,
         photos: [{ cloudId: "bilde" }],
         activeMembers: [{ id: kari, attended: 1, posts: 1, replies: 1 }],
      });

      await deleteEvent(eventId);
      expect(await getRecap(2026, today)).toEqual(nothing);
   });

   it("leaves out everything from an event only visible to organizers", async () => {
      await createEventWithEverything(await createUser("kari"), "event-organizers");
      expect(await getRecap(2026, today)).toEqual(nothing);
   });
});

it("ranks photos by likes, without videos, deleted photos and negative reactions", async () => {
   const kari = await createUser("kari");
   const ola = await createUser("ola");
   const eventId = await createEvent(kari, "Hyttetur");
   await uploadImages(eventId, ["unliked", "one", "two", "disliked", "deleted"]);
   await uploadImages(eventId, ["video"], "video/mp4");
   await insertImageLike(kari, "one", "heart");
   for (const userId of [kari, ola]) {
      await insertImageLike(userId, "two", "haha");
      await insertImageLike(userId, "disliked", "thumbsDown");
      await insertImageLike(userId, "deleted", "heart");
      await insertImageLike(userId, "video", "heart");
   }
   await deleteEventCloudinaryImage("deleted");

   const { photos, numberOfPhotos } = await getRecap(2026, today);
   expect(photos).toMatchObject([
      { cloudId: "two", numberOfLikes: 2, eventTitle: "Hyttetur" },
      { cloudId: "one", numberOfLikes: 1 },
   ]);
   expect(numberOfPhotos).toBe(4);
});

it("ranks members by events, posts and replies together", async () => {
   const kari = await createUser("kari");
   const ola = await createUser("ola");
   const per = await createUser("per");
   await createUser("passiv");
   const trip = await createEvent(kari, "Hyttetur");
   const party = await createEvent(kari, "Sommerfest");
   await updateIsUserParticipating(trip, ola, true, null);
   await updateIsUserParticipating(party, ola, true, null);
   await updateIsUserParticipating(party, per, false, null);
   const post = await createPost(trip, kari);
   await createReply(post, ola);
   await createReply(post, per);
   await createPost(party, kari);

   expect((await getRecap(2026, today)).activeMembers).toMatchObject([
      { name: "ola", attended: 2, posts: 0, replies: 1 },
      { name: "kari", attended: 0, posts: 2, replies: 0 },
      { name: "per", attended: 0, posts: 0, replies: 1 },
   ]);
});

it("changes year at midnight in Norway for posts and replies", async () => {
   const kari = await createUser("kari");
   const eventId = await createEvent(kari, "Nyttårsfest", { startDate: null });
   // 23:30 on December 31st, and 00:30 on January 1st in Norway
   const before = await createPost(eventId, kari, "2025-12-31T22:30:00Z");
   await createReply(before, kari, "2025-12-31T23:30:00Z");

   expect((await getRecap(2025, today)).activeMembers).toMatchObject([{ posts: 1, replies: 0 }]);
   expect((await getRecap(2026, today)).activeMembers).toMatchObject([{ posts: 0, replies: 1 }]);
});
