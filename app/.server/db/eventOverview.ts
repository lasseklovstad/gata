import {
   and,
   asc,
   count,
   desc,
   eq,
   exists,
   gte,
   isNotNull,
   isNull,
   like,
   lt,
   max,
   notLike,
   or,
   sql,
} from "drizzle-orm";

import { db } from "db/config.server";
import {
   cloudinaryImage,
   eventCloudinaryImages,
   eventMessages,
   eventOrganizer,
   eventParticipants,
   eventPolls,
   gataEvent,
   imageLikes,
   messages,
   poll,
   role,
   user,
   userRoles,
} from "db/schema";
import { RoleName } from "~/utils/roleUtils";

import { getEvent } from "./gataEvent";
import { getRecentDocuments, getRecentNews } from "./report";
import { getRecentRecaps } from "./yearlyRecap";

/**
 * Leaves out deleted events, and events only visible to their organizers and admins
 * @param userId an id, or the column with the id when the query is about several users
 */
export const isVisibleTo = (userId: string | typeof user.id) =>
   and(
      eq(gataEvent.isDeleted, false),
      or(
         eq(gataEvent.visibility, "everyone"),
         exists(
            db
               .select({ userId: eventOrganizer.userId })
               .from(eventOrganizer)
               .where(and(eq(eventOrganizer.eventId, gataEvent.id), eq(eventOrganizer.userId, userId)))
         ),
         exists(
            db
               .select({ userId: userRoles.usersId })
               .from(userRoles)
               .innerJoin(role, eq(role.id, userRoles.roleId))
               .where(and(eq(userRoles.usersId, userId), eq(role.roleName, RoleName.Admin)))
         )
      )
   );

/** Responds with 404 when the event is missing, deleted or hidden from the user */
export const getRequiredVisibleEvent = async (eventId: number, userId: string) => {
   const visibleEvents = await db
      .select({ id: gataEvent.id })
      .from(gataEvent)
      .where(and(eq(gataEvent.id, eventId), isVisibleTo(userId)));
   if (visibleEvents.length === 0) {
      throw new Response("Fant ikke arrangementet", { status: 404 });
   }
   return await getEvent(eventId);
};

const eventColumns = {
   id: gataEvent.id,
   title: gataEvent.title,
   startDate: gataEvent.startDate,
   startTime: gataEvent.startTime,
   endDate: gataEvent.endDate,
};

const lastDate = sql`coalesce(${gataEvent.endDate}, ${gataEvent.startDate})`;

/** Events that are not over, the first to start first */
export const getUpcomingEvents = async (userId: string, today: string) => {
   return await db
      .select({ ...eventColumns, startDate: sql<string>`${gataEvent.startDate}` })
      .from(gataEvent)
      .where(and(isVisibleTo(userId), gte(lastDate, today)))
      .orderBy(asc(gataEvent.startDate), sql`${gataEvent.startTime} asc nulls last`, asc(gataEvent.id));
};

export const getEventsWithoutDate = async (userId: string) => {
   return await db
      .select(eventColumns)
      .from(gataEvent)
      .where(and(isVisibleTo(userId), isNull(gataEvent.startDate)))
      .orderBy(desc(gataEvent.id));
};

const isPhoto = and(
   eq(cloudinaryImage.isDeleted, false),
   or(isNull(cloudinaryImage.type), notLike(cloudinaryImage.type, "video%"))
);

/** The cover is the image with most hearts, or the first one uploaded if there is a tie */
const getCover = () =>
   db
      .select({ cloudUrl: cloudinaryImage.cloudUrl })
      .from(eventCloudinaryImages)
      .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
      .leftJoin(imageLikes, and(eq(imageLikes.cloudId, cloudinaryImage.cloudId), eq(imageLikes.type, "heart")))
      .where(and(eq(eventCloudinaryImages.eventId, gataEvent.id), isPhoto))
      .groupBy(cloudinaryImage.cloudId)
      .orderBy(desc(count(imageLikes.userId)), sql`min(${eventCloudinaryImages}.rowid)`)
      .limit(1);

export const getPastEvents = async (userId: string, today: string) => {
   return await db
      .select({
         ...eventColumns,
         startDate: sql<string>`${gataEvent.startDate}`,
         coverUrl: sql<string | null>`${getCover()}`,
      })
      .from(gataEvent)
      .where(and(isVisibleTo(userId), lt(lastDate, today)))
      .orderBy(desc(gataEvent.startDate), desc(gataEvent.id));
};

/**
 * Events with photos that started on this date 2, 4, 6... years ago. Every second year, so nobody gets the same memories
 * two years in a row.
 * @param today yyyy-MM-dd
 */
export const isMemoryOn = (today: string) =>
   and(
      like(gataEvent.startDate, `%${today.slice(4)}`),
      lt(gataEvent.startDate, today),
      sql`(${Number(today.slice(0, 4))} - cast(substr(${gataEvent.startDate}, 1, 4) as integer)) % 2 = 0`,
      exists(
         db
            .select({ cloudId: cloudinaryImage.cloudId })
            .from(eventCloudinaryImages)
            .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
            .where(and(eq(eventCloudinaryImages.eventId, gataEvent.id), isPhoto))
      )
   );

/** The most recent year first */
export const getMemories = async (userId: string, today: string) => {
   return await db
      .select({
         id: gataEvent.id,
         title: gataEvent.title,
         startDate: sql<string>`${gataEvent.startDate}`,
         coverUrl: sql<string>`${getCover()}`,
      })
      .from(gataEvent)
      .where(and(isVisibleTo(userId), isMemoryOn(today)))
      .orderBy(desc(gataEvent.startDate), desc(gataEvent.id));
};

export const getEventAnswers = async (eventId: number) => {
   return await db
      .select({
         id: user.id,
         name: user.name,
         picture: user.picture,
         isParticipating: eventParticipants.isParticipating,
      })
      .from(eventParticipants)
      .innerJoin(user, eq(user.id, eventParticipants.userId))
      .where(and(eq(eventParticipants.eventId, eventId), isNotNull(eventParticipants.isParticipating)))
      .orderBy(asc(user.name));
};

const THUMBNAILS_PER_UPLOAD = 4;

const getRecentPosts = async (userId: string, limit: number) => {
   const posts = await db
      .select({
         id: messages.id,
         eventId: gataEvent.id,
         eventTitle: gataEvent.title,
         dateTime: messages.dateTime,
         message: messages.message,
         user: { name: user.name, picture: user.picture },
      })
      .from(eventMessages)
      .innerJoin(messages, eq(messages.id, eventMessages.messageId))
      .innerJoin(user, eq(user.id, messages.userId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventMessages.eventId))
      .where(isVisibleTo(userId))
      .orderBy(desc(messages.dateTime), desc(messages.id))
      .limit(limit);
   return posts.map((post) => ({ type: "post" as const, ...post }));
};

const getRecentPolls = async (userId: string, limit: number) => {
   const polls = await db
      .select({
         id: poll.id,
         eventId: gataEvent.id,
         eventTitle: gataEvent.title,
         dateTime: sql<Date>`${poll.createdAt}`.mapWith(poll.createdAt),
         name: poll.name,
      })
      .from(eventPolls)
      .innerJoin(poll, eq(poll.id, eventPolls.pollId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventPolls.eventId))
      .where(and(isVisibleTo(userId), isNotNull(poll.createdAt)))
      .orderBy(desc(poll.createdAt), desc(poll.id))
      .limit(limit);
   return polls.map((recentPoll) => ({ type: "poll" as const, ...recentPoll }));
};

/** One item per event and day in Norway, so a large upload doesn't push everything else out of the feed */
const getRecentPhotos = async (userId: string, limit: number) => {
   const uploadDay = sql<string>`date_in_norway(${cloudinaryImage.uploadedAt})`;
   const uploads = await db
      .select({
         eventId: gataEvent.id,
         eventTitle: gataEvent.title,
         day: uploadDay,
         dateTime: sql<Date>`${max(cloudinaryImage.uploadedAt)}`.mapWith(cloudinaryImage.uploadedAt),
         numberOfPhotos: count(),
      })
      .from(eventCloudinaryImages)
      .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventCloudinaryImages.eventId))
      .where(and(isVisibleTo(userId), eq(cloudinaryImage.isDeleted, false), isNotNull(cloudinaryImage.uploadedAt)))
      .groupBy(gataEvent.id, uploadDay)
      .orderBy(desc(max(cloudinaryImage.uploadedAt)))
      .limit(limit);

   return await Promise.all(
      uploads.map(async ({ day, ...upload }) => ({
         type: "photos" as const,
         id: `${upload.eventId}-${day}`,
         ...upload,
         thumbnails: await db
            .select({
               cloudId: cloudinaryImage.cloudId,
               cloudUrl: cloudinaryImage.cloudUrl,
               width: cloudinaryImage.width,
               height: cloudinaryImage.height,
               type: cloudinaryImage.type,
            })
            .from(eventCloudinaryImages)
            .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
            .where(
               and(
                  eq(eventCloudinaryImages.eventId, upload.eventId),
                  eq(cloudinaryImage.isDeleted, false),
                  eq(uploadDay, day)
               )
            )
            .orderBy(desc(sql`${eventCloudinaryImages}.rowid`))
            .limit(THUMBNAILS_PER_UPLOAD),
      }))
   );
};

export type Activity = Awaited<ReturnType<typeof getRecentActivity>>[number];

/** News, documents, yearly recaps, and posts, polls and photos from all events the user can see, newest first */
export const getRecentActivity = async (userId: string, limit = 20) => {
   const activities = await Promise.all([
      getRecentPosts(userId, limit),
      getRecentPolls(userId, limit),
      getRecentPhotos(userId, limit),
      getRecentNews(limit),
      getRecentDocuments(limit),
      getRecentRecaps(limit),
   ]);
   return activities
      .flat()
      .sort((a, b) => b.dateTime.valueOf() - a.dateTime.valueOf())
      .slice(0, limit);
};
