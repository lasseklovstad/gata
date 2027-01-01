import { and, asc, count, desc, eq, inArray, or, sql } from "drizzle-orm";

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
   messageLikes,
   messageReplies,
   messages,
   poll,
   pollOption,
   pollVote,
} from "db/schema";
import { getIsVideo } from "~/utils/file.utils";

import type { User } from "./user";

type AnnouncedFields = Pick<typeof gataEvent.$inferInsert, "startDate" | "visibility">;

const isPublished = ({ visibility }: Pick<AnnouncedFields, "visibility">) => visibility !== "event-organizers";

const isDateAnnounced = (event: AnnouncedFields) => Boolean(event.startDate) && isPublished(event);

export const insertEvent = async (event: Omit<typeof gataEvent.$inferInsert, "createdBy"> & { createdBy: string }) => {
   const now = new Date();
   const [{ eventId }] = await db
      .insert(gataEvent)
      .values({
         dateAnnouncedAt: isDateAnnounced(event) ? now : null,
         publishedAt: isPublished(event) ? now : null,
         ...event,
      })
      .returning({ eventId: gataEvent.id });
   await db.insert(eventOrganizer).values({ userId: event.createdBy, eventId });
   return eventId;
};

export type GataEvent = Awaited<ReturnType<typeof getEvent>>;

export const getEvent = async (eventId: number) => {
   const result = await db.query.gataEvent.findFirst({
      where: eq(gataEvent.id, eventId),
      with: { createdByUser: { with: { primaryUser: true } }, organizers: true },
   });

   if (!result) {
      throw new Error("Could not find event");
   }
   return result;
};

export const deleteEvent = async (eventId: number) => {
   await db.update(gataEvent).set({ isDeleted: true }).where(eq(gataEvent.id, eventId));
};

export const updateEvent = async (eventId: number, values: Partial<typeof gataEvent.$inferInsert>) => {
   const event = await getEvent(eventId);
   const updated = { ...event, ...values };
   const now = new Date();
   const announcedAt = isDateAnnounced(event) ? event.dateAnnouncedAt : now;
   const dateAnnouncedAt = isDateAnnounced(updated) ? announcedAt : null;
   const publishedBefore = isPublished(event) ? event.publishedAt : now;
   const publishedAt = isPublished(updated) ? publishedBefore : null;
   await db
      .update(gataEvent)
      .set({ ...values, dateAnnouncedAt, publishedAt })
      .where(eq(gataEvent.id, eventId));
};

export const getEventPollsSimple = async (eventId: number) => {
   return await db.query.eventPolls.findMany({
      where: eq(eventPolls.eventId, eventId),
      with: { poll: { columns: { id: true, name: true, isActive: true } } },
      orderBy: desc(eventPolls.pollId),
   });
};

export const getPoll = async (pollId: number) => {
   return await db.select().from(poll).where(eq(poll.id, pollId));
};

export type Poll = Awaited<ReturnType<typeof getEventPolls>>[number];

export const getEventPolls = async (eventId: number, loggedInUser: User) => {
   return (
      await db.query.eventPolls.findMany({
         where: eq(eventPolls.eventId, eventId),
         with: {
            poll: {
               with: {
                  pollOptions: true,
                  pollVotes: true,
               },
            },
         },
         orderBy: desc(eventPolls.pollId),
      })
   ).map((eventPoll) => ({
      ...eventPoll,
      poll: {
         ...eventPoll.poll,
         // Sort dates if not sorted
         pollOptions:
            eventPoll.poll.type === "date"
               ? eventPoll.poll.pollOptions.sort((a, b) => {
                    return new Date(a.textOption).valueOf() - new Date(b.textOption).valueOf();
                 })
               : eventPoll.poll.pollOptions,
         pollVotes: eventPoll.poll.pollVotes.map((pollVote) => ({
            ...pollVote,
            // Don't expose userId for vote if poll is Anonymous
            userId: eventPoll.poll.isAnonymous && loggedInUser.id !== pollVote.userId ? "" : pollVote.userId,
         })),
         numberOfVotes: [...new Set(eventPoll.poll.pollVotes.map((pollVote) => pollVote.userId))].length,
      },
   }));
};

/** The poll with its options, or undefined if the event has no such poll */
export const getEventPoll = async (eventId: number, pollId: number) => {
   const result = await db.query.eventPolls.findFirst({
      where: and(eq(eventPolls.eventId, eventId), eq(eventPolls.pollId, pollId)),
      with: { poll: { with: { pollOptions: true } } },
   });
   return result?.poll;
};

type InsertPollVote = {
   userId: string;
   pollId: number;
   options: number[];
};

export const insertPollVote = async ({ userId, pollId, options }: InsertPollVote) => {
   await db.delete(pollVote).where(and(eq(pollVote.userId, userId), eq(pollVote.pollId, pollId)));
   if (!options.length) return;
   await db.insert(pollVote).values(options.map((pollOptionId) => ({ pollId, pollOptionId, userId })));
};

export const updatePoll = async (pollId: number, values: Partial<typeof poll.$inferInsert>) => {
   if (values.isActive) {
      await db
         .update(poll)
         .set({ reopenedAt: new Date() })
         .where(and(eq(poll.id, pollId), eq(poll.isActive, false)));
   }
   await db.update(poll).set(values).where(eq(poll.id, pollId));
};

export const deletePoll = async (pollId: number) => {
   await db.delete(poll).where(eq(poll.id, pollId));
};

export const insertNewPoll = async (eventId: number, pollValues: typeof poll.$inferInsert, options: string[]) => {
   const [{ pollId }] = await db.insert(poll).values(pollValues).returning({ pollId: poll.id });
   await db.insert(eventPolls).values({ pollId, eventId });
   await db.insert(pollOption).values(options.map((textOption) => ({ textOption, pollId })));
};

export const insertPollOptions = async (pollId: number, options: string[]) => {
   await db.insert(pollOption).values(options.map((textOption) => ({ textOption, pollId })));
};

export const updateOrganizers = async (eventId: number, organizers: string[]) => {
   await db.delete(eventOrganizer).where(eq(eventOrganizer.eventId, eventId));
   await db.insert(eventOrganizer).values(organizers.map((userId) => ({ userId, eventId })));
};

export const insertAzureBlob = async (eventId: number, values: (typeof cloudinaryImage.$inferInsert)[]) => {
   await db.insert(cloudinaryImage).values(values);
   await db.insert(eventCloudinaryImages).values(values.map((file) => ({ eventId, cloudId: file.cloudId })));
};

export const getEventCloudinaryImages = async (eventId: number) => {
   const cloudImages = await db
      .select({
         cloudId: cloudinaryImage.cloudId,
         cloudUrl: cloudinaryImage.cloudUrl,
         width: cloudinaryImage.width,
         height: cloudinaryImage.height,
         type: cloudinaryImage.type,
      })
      .from(eventCloudinaryImages)
      .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
      .orderBy(desc(sql`${eventCloudinaryImages}.rowid`))
      .where(and(eq(eventCloudinaryImages.eventId, eventId), eq(cloudinaryImage.isDeleted, false)));

   return await addLikes(cloudImages);
};

export const addLikes = async <T extends { cloudId: string }>(cloudImages: T[]) => {
   if (cloudImages.length === 0) {
      return [];
   }

   const likes = await db.query.imageLikes.findMany({
      where: inArray(
         imageLikes.cloudId,
         cloudImages.map((image) => image.cloudId)
      ),
      with: { user: { columns: { name: true, picture: true } } },
   });

   return cloudImages.map((image) => ({
      ...image,
      likes: likes.filter((like) => like.cloudId === image.cloudId),
   }));
};

export const getEventCoverImageByHearts = async (eventId: number) => {
   const cloudImages = (await getEventCloudinaryImages(eventId)).filter((image) => !getIsVideo(image));

   // We only consider explicit heart reactions when picking the event cover image.
   const withHeartCount = cloudImages.map((image) => ({
      ...image,
      heartCount: image.likes.filter((like) => like.type === "heart").length,
   }));

   const maxHeartCount = withHeartCount.reduce((max, image) => Math.max(max, image.heartCount), 0);
   if (maxHeartCount === 0) {
      return null;
   }

   // Images are returned newest-first. Reverse to prefer oldest when heart counts tie.
   const oldestFirst = [...withHeartCount].reverse();
   const coverImage = oldestFirst.find((image) => image.heartCount === maxHeartCount);

   if (!coverImage) {
      return null;
   }

   return {
      cloudId: coverImage.cloudId,
      cloudUrl: coverImage.cloudUrl,
      width: coverImage.width,
      height: coverImage.height,
      type: coverImage.type,
   };
};

export const deleteEventCloudinaryImage = async (cloudId: string) => {
   await db.update(cloudinaryImage).set({ isDeleted: true }).where(eq(cloudinaryImage.cloudId, cloudId));
};

export const getNumberOfImages = async (eventId: number) => {
   return (
      await db
         .select({ count: count() })
         .from(eventCloudinaryImages)
         .innerJoin(cloudinaryImage, eq(cloudinaryImage.cloudId, eventCloudinaryImages.cloudId))
         .where(and(eq(eventCloudinaryImages.eventId, eventId), eq(cloudinaryImage.isDeleted, false)))
   )[0].count;
};

export type EventParticipant = Awaited<ReturnType<typeof getEventParticipants>>[number];

export const getEventParticipants = async (eventId: number) => {
   return await db.query.eventParticipants.findMany({
      where: eq(eventParticipants.eventId, eventId),
      with: { user: { with: { primaryUser: true } } },
   });
};

export const getEventParticipant = async (eventId: number, userId: string) => {
   return await db.query.eventParticipants.findFirst({
      where: and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId)),
      with: { user: { with: { primaryUser: true } } },
   });
};

export const updateIsUserParticipating = async (
   eventId: number,
   userId: string,
   isParticipating: boolean,
   notAttendingReason: string | null
) => {
   await db
      .insert(eventParticipants)
      .values({ eventId, userId, isParticipating, notAttendingReason })
      .onConflictDoUpdate({
         target: [eventParticipants.eventId, eventParticipants.userId],
         set: { isParticipating, notAttendingReason },
      });
};

export const updateIsUserUnsubscribed = async (eventId: number, userId: string, unsubscribed: boolean) => {
   await db
      .insert(eventParticipants)
      .values({ eventId, userId, unsubscribed })
      .onConflictDoUpdate({
         target: [eventParticipants.eventId, eventParticipants.userId],
         set: { unsubscribed },
      });
};

export const getEventMessages = async (eventId: number) => {
   return await db.query.eventMessages.findMany({
      where: eq(eventMessages.eventId, eventId),
      with: {
         message: {
            with: {
               user: { columns: { name: true, picture: true } },
               likes: { with: { user: { columns: { name: true, picture: true } } } },
               replies: {
                  with: {
                     reply: {
                        with: {
                           user: { columns: { name: true, picture: true } },
                           likes: { with: { user: { columns: { name: true, picture: true } } } },
                        },
                     },
                  },
                  orderBy: asc(messageReplies.replyId),
               },
            },
         },
      },
      orderBy: desc(eventMessages.messageId),
   });
};

export const insertEventMessage = async (eventId: number, userId: string, message: string) => {
   const [{ messageId }] = await db.insert(messages).values({ userId, message }).returning({ messageId: messages.id });
   await db.insert(eventMessages).values({ messageId, eventId });
   return messageId;
};

/** Both posts and replies */
export const isMessageInEvent = async (eventId: number, messageId: number) => {
   const parents = db
      .select({ id: messageReplies.messageId })
      .from(messageReplies)
      .where(eq(messageReplies.replyId, messageId));
   const posts = await db
      .select()
      .from(eventMessages)
      .where(
         and(
            eq(eventMessages.eventId, eventId),
            or(eq(eventMessages.messageId, messageId), inArray(eventMessages.messageId, parents))
         )
      );
   return posts.length > 0;
};

export const insertEventMessageReply = async (userId: string, messageId: number, reply: string) => {
   const [{ replyId }] = await db
      .insert(messages)
      .values({ userId, message: reply })
      .returning({ replyId: messages.id });
   await db.insert(messageReplies).values({ messageId, replyId });
   return replyId;
};

export const insertMessageLike = async (userId: string, messageId: number, type: string) => {
   await db
      .insert(messageLikes)
      .values({ userId, messageId, type })
      .onConflictDoUpdate({
         target: [messageLikes.messageId, messageLikes.userId],
         set: { userId, messageId, type },
      });
};

export const deleteMessageLike = async (userId: string, messageId: number) => {
   await db.delete(messageLikes).where(and(eq(messageLikes.messageId, messageId), eq(messageLikes.userId, userId)));
};

export const insertImageLike = async (userId: string, cloudId: string, type: string) => {
   await db
      .insert(imageLikes)
      .values({ userId, cloudId, type })
      .onConflictDoUpdate({
         target: [imageLikes.cloudId, imageLikes.userId],
         set: { userId, cloudId, type },
      });
};

export const deleteImageLike = async (userId: string, imageId: string) => {
   await db.delete(imageLikes).where(and(eq(imageLikes.cloudId, imageId), eq(imageLikes.userId, userId)));
};
