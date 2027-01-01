import { and, eq, exists, getTableColumns, gt, inArray, isNull, ne, or } from "drizzle-orm";
import { union } from "drizzle-orm/sqlite-core";

import { db } from "db/config.server";
import {
   eventOrganizer,
   eventParticipants,
   externalUser,
   messageReplies,
   messages,
   pushSubscriptions,
   role,
   user,
   userRoles,
} from "db/schema";
import { RoleName } from "~/utils/roleUtils";

export const insertPushSubscription = async (userId: string, endpoint: string, subscription: PushSubscriptionJSON) => {
   await db.insert(pushSubscriptions).values({ userId, subscription, endpoint });
   await db.update(user).set({ pushLostAt: null, pushTurnedOffAt: null }).where(eq(user.id, userId));
};

/** Turns push off on a device because the user asked for it */
export const turnOffPushSubscription = (userId: string, endpoint: string) =>
   db.transaction((tx) => {
      tx.delete(pushSubscriptions)
         .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)))
         .run();
      tx.update(user).set({ pushTurnedOffAt: new Date() }).where(eq(user.id, userId)).run();
   });

/**
 * Removes a subscription that the push service says no longer exists.
 * @returns whether the user lost push. They haven't if they have it on another device, or have turned it off themselves
 * and this was an old device they no longer use
 */
export const removeLostSubscription = (endpoint: string) =>
   db.transaction((tx) => {
      const lost = tx
         .delete(pushSubscriptions)
         .where(eq(pushSubscriptions.endpoint, endpoint))
         .returning({ userId: pushSubscriptions.userId })
         .get();
      if (!lost) return false;
      const { userId } = lost;
      const remaining = tx.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).all();
      if (remaining.length > 0) return false;
      const { changes } = tx
         .update(user)
         .set({ pushLostAt: new Date(), pushLostEmailedAt: null })
         .where(and(eq(user.id, userId), isNull(user.pushTurnedOffAt)))
         .run();
      return changes > 0;
   });

/** Finds users who lost push after a time and haven't been emailed, and saves them as emailed so no one gets it twice */
export const claimPushLostEmails = (now: Date, lostAfter: Date) =>
   db.transaction((tx) => {
      const users = tx
         .select({ id: user.id, email: externalUser.email, pushLostAt: user.pushLostAt })
         .from(user)
         .innerJoin(externalUser, eq(externalUser.id, user.primaryExternalUserId))
         .where(and(gt(user.pushLostAt, lostAfter), isNull(user.pushLostEmailedAt)))
         .all();
      const ids = users.map(({ id }) => id);
      tx.update(user).set({ pushLostEmailedAt: now }).where(inArray(user.id, ids)).run();
      return users;
   });

/** Makes an email that couldn't be sent available again */
export const releasePushLostEmail = (userId: string) =>
   db.update(user).set({ pushLostEmailedAt: null }).where(eq(user.id, userId)).run();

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
