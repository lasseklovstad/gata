import { and, eq, exists, getTableColumns, gt, isNull, ne, or } from "drizzle-orm";
import { union } from "drizzle-orm/sqlite-core";

import { db } from "db/config.server";
import {
   eventOrganizer,
   eventParticipants,
   externalUser,
   messageReplies,
   messages,
   pushStatus,
   pushSubscriptions,
   role,
   user,
   userRoles,
} from "db/schema";
import { RoleName } from "~/utils/roleUtils";

export const insertPushSubscription = async (userId: string, endpoint: string, subscription: PushSubscriptionJSON) => {
   await db.insert(pushSubscriptions).values({ userId, subscription, endpoint });
   await db.delete(pushStatus).where(eq(pushStatus.userId, userId));
};

/** Turns push off on a device because the user asked for it */
export const turnOffPushSubscription = (userId: string, endpoint: string) =>
   db.transaction((tx) => {
      tx.delete(pushSubscriptions)
         .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)))
         .run();
      tx.insert(pushStatus)
         .values({ userId })
         .onConflictDoUpdate({ target: pushStatus.userId, set: { lostAt: null } })
         .run();
   });

/**
 * Removes a subscription that the push service says no longer exists, and saves that the user lost push. They haven't if
 * they have it on another device, or have turned it off themselves and this was an old device they no longer use.
 */
export const removeLostSubscription = (endpoint: string) =>
   db.transaction((tx) => {
      const lost = tx
         .delete(pushSubscriptions)
         .where(eq(pushSubscriptions.endpoint, endpoint))
         .returning({ userId: pushSubscriptions.userId })
         .get();
      if (!lost) return;
      const { userId } = lost;
      const remaining = tx.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).all();
      if (remaining.length > 0) return;
      // The user already has a status if they have turned push off
      tx.insert(pushStatus).values({ userId, lostAt: new Date() }).onConflictDoNothing().run();
   });

/** Finds users who lost push after a time and haven't been emailed about it */
export const getUsersToEmailAboutLostPush = (lostAfter: Date) =>
   db
      .select({ id: user.id, email: externalUser.email, lostAt: pushStatus.lostAt })
      .from(pushStatus)
      .innerJoin(user, eq(user.id, pushStatus.userId))
      .innerJoin(externalUser, eq(externalUser.id, user.primaryExternalUserId))
      .where(and(gt(pushStatus.lostAt, lostAfter), isNull(pushStatus.lostEmailedAt)));

export const savePushLostEmailed = async (userId: string) => {
   await db.update(pushStatus).set({ lostEmailedAt: new Date() }).where(eq(pushStatus.userId, userId));
};

export const getAllSubscriptions = async (notIncludedUser: string) => {
   return await db.select().from(pushSubscriptions).where(ne(pushSubscriptions.userId, notIncludedUser));
};

export const getMemberSubscriptions = async () => {
   return await db
      // A user can have the same role twice
      .selectDistinct(getTableColumns(pushSubscriptions))
      .from(pushSubscriptions)
      .innerJoin(userRoles, eq(userRoles.usersId, pushSubscriptions.userId))
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(eq(role.roleName, RoleName.Member));
};

export const getSubscriptionByUserId = async (userId: string) => {
   return await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
};

export const getPushEndpoints = async (userId: string) => {
   const subscriptions = await db
      .select({ endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
   return subscriptions.map(({ endpoint }) => endpoint);
};

export const getAllUsersWithSubscription = async (notIncludedUser: string) => {
   return await db
      .select()
      .from(user)
      .where(
         and(
            ne(user.id, notIncludedUser),
            exists(
               db
                  .select({ id: pushSubscriptions.userId })
                  .from(pushSubscriptions)
                  .where(eq(pushSubscriptions.userId, user.id))
            )
         )
      );
};

export const getAllSubscriptionsForEvent = async (eventId: number, notIncludedUser: string) => {
   return await db
      .select({ ...getTableColumns(pushSubscriptions), name: user.name, unsubscribed: eventParticipants.unsubscribed })
      .from(pushSubscriptions)
      .leftJoin(
         eventParticipants,
         and(eq(eventParticipants.userId, pushSubscriptions.userId), eq(eventParticipants.eventId, eventId))
      )
      .innerJoin(user, eq(user.id, pushSubscriptions.userId))
      .where(ne(pushSubscriptions.userId, notIncludedUser));
};

export const getAllSubscriptionsNotUnsubscribedEvent = async (eventId: number, notIncludedUser: string) => {
   return await db
      .select({ ...getTableColumns(pushSubscriptions), name: user.name })
      .from(pushSubscriptions)
      .leftJoin(
         eventParticipants,
         and(eq(eventParticipants.userId, pushSubscriptions.userId), eq(eventParticipants.eventId, eventId))
      )
      .innerJoin(user, eq(user.id, pushSubscriptions.userId))
      .where(
         and(
            ne(pushSubscriptions.userId, notIncludedUser),
            or(isNull(eventParticipants.unsubscribed), eq(eventParticipants.unsubscribed, false))
         )
      );
};

export const getAllSubscriptionsInvolvedInMessage = async (messageId: number, notIncludedUser: string) => {
   return await union(
      // Users from message
      db
         .select(getTableColumns(pushSubscriptions))
         .from(messages)
         .innerJoin(pushSubscriptions, eq(messages.userId, pushSubscriptions.userId))
         .where(and(eq(messages.id, messageId), ne(pushSubscriptions.userId, notIncludedUser))),
      // Users from replies
      db
         .select(getTableColumns(pushSubscriptions))
         .from(messageReplies)
         .innerJoin(messages, eq(messages.id, messageReplies.replyId))
         .innerJoin(pushSubscriptions, eq(messages.userId, pushSubscriptions.userId))
         .where(and(eq(messageReplies.messageId, messageId), ne(pushSubscriptions.userId, notIncludedUser)))
   );
};

export const getSubscriptionForMessage = async (messageId: number, notIncludedUser: string) => {
   return await db
      .select({ subscription: pushSubscriptions.subscription })
      .from(messages)
      .innerJoin(pushSubscriptions, eq(messages.userId, pushSubscriptions.userId))
      .where(and(eq(messages.id, messageId), ne(pushSubscriptions.userId, notIncludedUser)));
};

export const getAllSubscriptionEventOrganizers = async (eventId: number, notIncludedUser: string) => {
   return await db
      .select({ subscription: pushSubscriptions.subscription })
      .from(pushSubscriptions)
      .innerJoin(eventOrganizer, eq(eventOrganizer.userId, pushSubscriptions.userId))
      .where(and(eq(eventOrganizer.eventId, eventId), ne(pushSubscriptions.userId, notIncludedUser)));
};
