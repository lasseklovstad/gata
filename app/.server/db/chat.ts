import { and, asc, count, desc, eq, gt, gte, isNotNull, isNull, lt, ne, or } from "drizzle-orm";

import { db } from "db/config.server";
import { chatImages, chatMessages, cloudinaryImage, messages, role, user, userRoles } from "db/schema";
import { RoleName } from "~/utils/roleUtils";

const withUser = { user: { columns: { name: true, picture: true } } } as const;

const withImages = {
   images: {
      with: { image: { columns: { cloudId: true, cloudUrl: true, width: true, height: true, type: true } } },
      orderBy: asc(chatImages.position),
   },
} as const;

export type ChatMessage = Awaited<ReturnType<typeof getChatMessages>>[number];

/** The newest messages, in the order they were written */
export const getChatMessages = async (limit: number) => {
   const newestFirst = await db.query.chatMessages.findMany({
      with: {
         message: { with: { ...withUser, likes: { with: withUser } } },
         replyTo: { with: { message: { with: withUser }, ...withImages } },
         ...withImages,
      },
      orderBy: desc(chatMessages.messageId),
      limit,
   });
   return newestFirst.reverse().map(({ message, replyTo, images }) => ({
      ...message,
      images: images.map(({ image }) => image),
      replyTo: replyTo && {
         id: replyTo.messageId,
         message: replyTo.message.message,
         user: replyTo.message.user,
         numberOfImages: replyTo.images.length,
      },
   }));
};

export const getNumberOfChatMessages = async () => {
   return (await db.select({ count: count() }).from(chatMessages))[0].count;
};

/** @returns how many of the newest messages to get for this one to be included */
export const getChatLimitToInclude = async (messageId: number) => {
   return (await db.select({ count: count() }).from(chatMessages).where(gte(chatMessages.messageId, messageId)))[0]
      .count;
};

/** @returns undefined if the message isn't in the chat */
export const getChatMessageAuthorId = async (messageId: number) => {
   const message = await db.query.chatMessages.findFirst({
      where: eq(chatMessages.messageId, messageId),
      with: { message: { columns: { userId: true } } },
   });
   return message?.message.userId;
};

/** Messages from others that are newer than the last one the user has seen */
export const getNumberOfUnreadChatMessages = async (userId: string, lastReadMessageId: number | null) => {
   const [unread] = await db
      .select({ count: count() })
      .from(chatMessages)
      .innerJoin(messages, eq(messages.id, chatMessages.messageId))
      .where(and(gt(chatMessages.messageId, lastReadMessageId ?? 0), ne(messages.userId, userId)));
   return unread.count;
};

export type ChatReader = Awaited<ReturnType<typeof getChatReaders>>[number];

/** How far the other members have read */
export const getChatReaders = async (notIncludedUser: string) => {
   const readers = await db
      // A user can have the same role twice
      .selectDistinct({
         id: user.id,
         name: user.name,
         picture: user.picture,
         lastReadMessageId: user.chatLastReadMessageId,
      })
      .from(user)
      .innerJoin(userRoles, eq(userRoles.usersId, user.id))
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(
         and(eq(role.roleName, RoleName.Member), ne(user.id, notIncludedUser), isNotNull(user.chatLastReadMessageId))
      )
      .orderBy(asc(user.name));
   return readers.map((reader) => ({ ...reader, lastReadMessageId: reader.lastReadMessageId ?? 0 }));
};

/**
 * Never goes back, since a phone and a computer can have the chat open at the same time
 * @returns false if the user had already read it
 */
export const markChatAsRead = async (userId: string, messageId: number) => {
   const { changes } = await db
      .update(user)
      .set({ chatLastReadMessageId: messageId })
      .where(
         and(eq(user.id, userId), or(isNull(user.chatLastReadMessageId), lt(user.chatLastReadMessageId, messageId)))
      );
   return changes > 0;
};

type NewChatMessage = {
   userId: string;
   message: string;
   replyToId?: number;
   images?: (typeof cloudinaryImage.$inferInsert)[];
};

export const insertChatMessage = ({ userId, message, replyToId, images = [] }: NewChatMessage) => {
   return db.transaction((tx) => {
      const { messageId } = tx.insert(messages).values({ userId, message }).returning({ messageId: messages.id }).get();
      tx.insert(chatMessages).values({ messageId, replyToId }).run();
      for (const [position, image] of images.entries()) {
         tx.insert(cloudinaryImage).values(image).run();
         tx.insert(chatImages).values({ messageId, cloudId: image.cloudId, position }).run();
      }
      return messageId;
   });
};
