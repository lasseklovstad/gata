import { and, asc, between, count, desc, eq, isNull, lte, min, notInArray, notLike, or, sql } from "drizzle-orm";

import { db } from "db/config.server";
import {
   cloudinaryImage,
   eventCloudinaryImages,
   eventMessages,
   eventParticipants,
   gataEvent,
   imageLikes,
   messageReplies,
   messages,
   user,
   yearlyRecap,
} from "db/schema";

import { addLikes } from "./gataEvent";

const NUMBER_OF_PHOTOS = 6;
const NUMBER_OF_MEMBERS = 5;

/** The recap is the same for everyone, so organizers and admins don't see their hidden events here either */
const isIncluded = and(eq(gataEvent.isDeleted, false), eq(gataEvent.visibility, "everyone"));

/** Events later in the year have not happened yet */
const isHeldIn = (year: number, today: string) =>
   and(isIncluded, between(gataEvent.startDate, `${year}-01-01`, `${year}-12-31`), lte(gataEvent.startDate, today));

const isPhoto = and(
   eq(cloudinaryImage.isDeleted, false),
   or(isNull(cloudinaryImage.type), notLike(cloudinaryImage.type, "video%"))
);

const isWrittenIn = (year: number) =>
   between(sql`date_in_norway(${messages.dateTime})`, `${year}-01-01`, `${year}-12-31`);

/** @returns undefined if there are no events yet */
export const getFirstEventYear = async (today: string) => {
   const [{ firstDate }] = await db
      .select({ firstDate: min(gataEvent.startDate) })
      .from(gataEvent)
      .where(and(isIncluded, lte(gataEvent.startDate, today)));
   return firstDate ? Number(firstDate.slice(0, 4)) : undefined;
};

/** @returns false if it was already published */
export const insertPublishedRecap = async (year: number) => {
   return (await db.insert(yearlyRecap).values({ year }).onConflictDoNothing().returning()).length > 0;
};

/** Makes the recap available for publishing again */
export const deletePublishedRecap = async (year: number) => {
   await db.delete(yearlyRecap).where(eq(yearlyRecap.year, year));
};

export const getRecentRecaps = async (limit: number) => {
   const recaps = await db
      .select({ id: yearlyRecap.year, dateTime: yearlyRecap.publishedAt })
      .from(yearlyRecap)
      .orderBy(desc(yearlyRecap.publishedAt))
      .limit(limit);
   return recaps.map((recap) => ({ type: "recap" as const, ...recap }));
};

const getEvents = async (year: number, today: string) => {
   return await db
      .select({
         id: gataEvent.id,
         title: gataEvent.title,
         startDate: sql<string>`${gataEvent.startDate}`,
         numberOfAttending: count(eventParticipants.userId),
      })
      .from(gataEvent)
      .leftJoin(
         eventParticipants,
         and(eq(eventParticipants.eventId, gataEvent.id), eq(eventParticipants.isParticipating, true))
      )
      .where(isHeldIn(year, today))
      .groupBy(gataEvent.id)
      .orderBy(asc(gataEvent.startDate), asc(gataEvent.id));
};

/** Photos follow the year of their event, since old ones have no upload date */
const getNumberOfPhotos = async (year: number, today: string) => {
   const [result] = await db
      .select({ numberOfPhotos: count() })
      .from(eventCloudinaryImages)
      .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventCloudinaryImages.eventId))
      .where(and(isHeldIn(year, today), isPhoto));
   return result.numberOfPhotos;
};

const getMostLikedPhotos = async (year: number, today: string) => {
   const numberOfLikes = count(imageLikes.userId);
   const photos = await db
      .select({
         cloudId: cloudinaryImage.cloudId,
         cloudUrl: cloudinaryImage.cloudUrl,
         width: cloudinaryImage.width,
         height: cloudinaryImage.height,
         type: cloudinaryImage.type,
         eventId: gataEvent.id,
         eventTitle: gataEvent.title,
         numberOfLikes,
      })
      .from(eventCloudinaryImages)
      .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventCloudinaryImages.eventId))
      .innerJoin(
         imageLikes,
         and(eq(imageLikes.cloudId, cloudinaryImage.cloudId), notInArray(imageLikes.type, ["thumbsDown", "angry"]))
      )
      .where(and(isHeldIn(year, today), isPhoto))
      .groupBy(cloudinaryImage.cloudId)
      .orderBy(desc(numberOfLikes), sql`min(${eventCloudinaryImages}.rowid)`)
      .limit(NUMBER_OF_PHOTOS);
   return await addLikes(photos);
};

/** Only counts what we know both who did and when, which leaves out votes, likes and uploaded photos */
const getActivityByMember = async (year: number, today: string) => {
   const member = { id: user.id, name: user.name, picture: user.picture };
   const [attended, posts, replies] = await Promise.all([
      db
         .select({ ...member, count: count() })
         .from(eventParticipants)
         .innerJoin(user, eq(user.id, eventParticipants.userId))
         .innerJoin(gataEvent, eq(gataEvent.id, eventParticipants.eventId))
         .where(and(isHeldIn(year, today), eq(eventParticipants.isParticipating, true)))
         .groupBy(user.id),
      db
         .select({ ...member, count: count() })
         .from(eventMessages)
         .innerJoin(messages, eq(messages.id, eventMessages.messageId))
         .innerJoin(user, eq(user.id, messages.userId))
         .innerJoin(gataEvent, eq(gataEvent.id, eventMessages.eventId))
         .where(and(isIncluded, isWrittenIn(year)))
         .groupBy(user.id),
      db
         .select({ ...member, count: count() })
         .from(messageReplies)
         .innerJoin(messages, eq(messages.id, messageReplies.replyId))
         .innerJoin(eventMessages, eq(eventMessages.messageId, messageReplies.messageId))
         .innerJoin(user, eq(user.id, messages.userId))
         .innerJoin(gataEvent, eq(gataEvent.id, eventMessages.eventId))
         .where(and(isIncluded, isWrittenIn(year)))
         .groupBy(user.id),
   ]);

   const countFor = (rows: typeof attended, userId: string) => rows.find((row) => row.id === userId)?.count ?? 0;
   const members = new Map(
      [...attended, ...posts, ...replies].map(({ id, name, picture }) => [id, { id, name, picture }])
   );
   return [...members.values()].map((activeMember) => ({
      ...activeMember,
      attended: countFor(attended, activeMember.id),
      posts: countFor(posts, activeMember.id),
      replies: countFor(replies, activeMember.id),
   }));
};

/** @param today yyyy-MM-dd */
export const getRecap = async (year: number, today: string) => {
   const [events, numberOfPhotos, photos, members] = await Promise.all([
      getEvents(year, today),
      getNumberOfPhotos(year, today),
      getMostLikedPhotos(year, today),
      getActivityByMember(year, today),
   ]);
   const getScore = (member: (typeof members)[number]) => member.attended + member.posts + member.replies;
   return {
      events,
      numberOfPhotos,
      numberOfMessages: members.reduce((sum, member) => sum + member.posts + member.replies, 0),
      photos,
      activeMembers: members
         .sort((a, b) => getScore(b) - getScore(a) || b.attended - a.attended || a.name.localeCompare(b.name, "nb"))
         .slice(0, NUMBER_OF_MEMBERS),
   };
};
