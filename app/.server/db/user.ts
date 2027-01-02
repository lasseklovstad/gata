import { and, count, desc, eq, gt, inArray, isNull, ne, notExists, notInArray, or, sql } from "drizzle-orm";

import { db } from "db/config.server";
import {
   contingent,
   externalUser,
   messages,
   pushSubscriptions,
   responsibilityYear,
   role,
   user,
   userRoles,
} from "db/schema";
import type { LoginProfile } from "~/types/LoginProfile";
import { normalizeEmail } from "~/utils/emailUtils";
import { RoleName } from "~/utils/roleUtils";

import { deletePassword } from "./password";

export type User = Awaited<ReturnType<typeof getUser>>;

export const getUser = async (userId: string) => {
   const currentYear = new Date().getFullYear();
   const userResult = await db.query.user.findFirst({
      where: eq(user.id, userId),
      with: {
         externalUsers: true,
         roles: { with: { role: true }, columns: { roleId: true } },
         contingents: true,
         primaryUser: true,
         responsibilityYears: { where: eq(responsibilityYear.year, currentYear), with: { responsibility: true } },
      },
   });
   if (!userResult) {
      throw new Error("Fant ingen bruker");
   }
   return userResult;
};

export const getUserByName = (name: string) => {
   return db.query.user.findFirst({ where: eq(user.name, name) });
};

export const getOptionalUserFromExternalUserId = async (externalUserId: string) => {
   const currentYear = new Date().getFullYear();
   const userResult = await db.query.externalUser.findFirst({
      columns: {},
      where: eq(externalUser.id, externalUserId),
      with: {
         user: {
            with: {
               externalUsers: true,
               roles: { with: { role: true }, columns: { roleId: true } },
               contingents: true,
               primaryUser: true,
               responsibilityYears: { where: eq(responsibilityYear.year, currentYear), with: { responsibility: true } },
            },
         },
      },
   });
   return userResult?.user;
};

export const getUsers = () => {
   const currentYear = new Date().getFullYear();
   return db.query.user.findMany({
      with: {
         externalUsers: true,
         roles: { with: { role: true }, columns: { roleId: true } },
         contingents: true,
         primaryUser: true,
         responsibilityYears: { where: eq(responsibilityYear.year, currentYear), with: { responsibility: true } },
      },
   });
};

export const getNotMemberUsers = () => {
   return db.query.externalUser.findMany({ where: isNull(externalUser.userId) });
};

const getExternalUsersByEmail = (email: string) => {
   return db.query.externalUser.findMany({
      where: eq(sql`lower(${externalUser.email})`, normalizeEmail(email)),
      with: { user: { columns: { primaryExternalUserId: true } } },
      orderBy: desc(externalUser.lastSeen),
   });
};

/**
 * Finds who to log in as when someone has proven that they own an email.
 * The same email can belong to several external users, e.g. from when members could log in with both Google and Facebook.
 * @returns undefined for a new email, "conflict" if the email leads to different users
 */
export const findExternalUserForLogin = async (email: string) => {
   const externalUsers = await getExternalUsersByEmail(email);
   const linked = externalUsers.filter((externalUser) => externalUser.userId !== null);
   if (new Set(linked.map((externalUser) => externalUser.userId)).size > 1) {
      return "conflict";
   }
   return linked.find(({ id, user }) => id === user?.primaryExternalUserId) ?? linked.at(0) ?? externalUsers.at(0);
};

export const getUserNames = async () => {
   return (await db.select({ name: user.name }).from(user)).map(({ name }) => name);
};

export const deleteUser = (userId: string) => {
   db.transaction((tx) => {
      tx.delete(user).where(eq(user.id, userId)).run();
      // Their messages are deleted too, and SQLite gives the highest ids to new messages, which nobody has read
      const newest = tx.select({ id: messages.id }).from(messages).orderBy(desc(messages.id)).limit(1).get();
      const newestId = newest?.id ?? 0;
      tx.update(user).set({ chatLastReadMessageId: newestId }).where(gt(user.chatLastReadMessageId, newestId)).run();
   });
};

export type ResponsibilityYear = Awaited<ReturnType<typeof getResponsibilityYears>>[number];

export const getResponsibilityYears = (userId: string) => {
   return db.query.responsibilityYear.findMany({
      where: eq(responsibilityYear.userId, userId),
      with: {
         responsibility: true,
         note: true,
      },
      orderBy: desc(responsibilityYear.year),
   });
};

export const insertOrUpdateExternalUser = async ({ email, id, name, photo }: LoginProfile) => {
   const values = {
      email,
      lastSeen: new Date(),
      name: name ?? email,
      picture: photo,
   };
   return await db
      .insert(externalUser)
      .values({
         id,
         ...values,
      })
      .onConflictDoUpdate({ target: externalUser.id, set: values })
      .returning({ id: externalUser.id });
};

/**
 * Records that an external user was active. Called from the root loader on every
 * page load, since the 400-day session cookie means actual logins are rare.
 * A no-op (0 rows) if the external user no longer exists.
 */
export const updateExternalUserLastSeen = async (externalUserId: string) => {
   await db.update(externalUser).set({ lastSeen: new Date() }).where(eq(externalUser.id, externalUserId));
};

export const getNumberOfAdmins = async () => {
   return await db
      .select({ count: count() })
      .from(user)
      .leftJoin(userRoles, eq(user.id, userRoles.usersId))
      .leftJoin(role, eq(userRoles.roleId, role.id))
      .where(eq(role.roleName, RoleName.Admin));
};

export const insertUser = async (externalUserId: string, roleName?: RoleName) => {
   const [externalUserResult] = await db.select().from(externalUser).where(eq(externalUser.id, externalUserId));
   const [createdUser] = await db
      .insert(user)
      .values({
         primaryExternalUserId: externalUserId,
         name: externalUserResult.name,
         picture: externalUserResult.picture ?? "/no-profile.jpg",
      })
      .returning({ id: user.id });
   await db.update(externalUser).set({ userId: createdUser.id }).where(eq(externalUser.id, externalUserId));
   if (roleName !== undefined) {
      const [userRole] = await db.selectDistinct().from(role).where(eq(role.roleName, roleName));
      await db.insert(userRoles).values({ usersId: createdUser.id, roleId: userRole.id });
   }
   return createdUser.id;
};

export const updateUser = async (
   userId: string,
   values: Partial<Omit<typeof user.$inferSelect, "id" | "primaryExternalUserId">>
) => {
   await db.update(user).set(values).where(eq(user.id, userId));
};

export const updateLinkedExternalUsers = async (userId: string, externalUserIds: string[]) => {
   await db
      .update(externalUser)
      .set({ userId: null })
      .where(and(eq(externalUser.userId, userId), notInArray(externalUser.id, externalUserIds)));
   await db.update(externalUser).set({ userId }).where(inArray(externalUser.id, externalUserIds));
};

/** @returns false if the external user isn't linked to the user */
export const updatePrimaryEmail = async (userId: string, primaryExternalUserId: string) => {
   const linked = await db
      .select({ id: externalUser.id })
      .from(externalUser)
      .where(and(eq(externalUser.id, primaryExternalUserId), eq(externalUser.userId, userId)));
   if (linked.length === 0) {
      return false;
   }
   await db.update(user).set({ primaryExternalUserId }).where(eq(user.id, userId));
   return true;
};

export const deleteExternalUser = async (externalUserId: string) => {
   const deleted = (await db.delete(externalUser).where(eq(externalUser.id, externalUserId)).returning()).at(0);
   if (deleted && (await getExternalUsersByEmail(deleted.email)).length === 0) {
      await deletePassword(deleted.email);
   }
};

export const getSubscribedUsers = async () => {
   return await db
      .select({ id: user.id, name: externalUser.name, email: externalUser.email })
      .from(user)
      .innerJoin(externalUser, eq(externalUser.id, user.primaryExternalUserId))
      .innerJoin(userRoles, eq(userRoles.usersId, user.id))
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(and(eq(user.subscribe, true), eq(role.roleName, RoleName.Member)));
};

/** Members who want email, and don't have push notifications on any device */
export const getSubscribedUsersWithoutPush = async (notIncludedUser: string) => {
   return await db
      // A user can have the same role twice
      .selectDistinct({ email: externalUser.email })
      .from(user)
      .innerJoin(externalUser, eq(externalUser.id, user.primaryExternalUserId))
      .innerJoin(userRoles, eq(userRoles.usersId, user.id))
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(
         and(
            eq(user.subscribe, true),
            eq(role.roleName, RoleName.Member),
            ne(user.id, notIncludedUser),
            notExists(db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id)))
         )
      );
};

export const getUsersThatHasNotPaidContingent = async (year: number) => {
   return await db
      // A user can have the same role twice
      .selectDistinct({ id: user.id, email: externalUser.email, amount: contingent.amount })
      .from(user)
      .leftJoin(contingent, and(eq(contingent.userId, user.id), eq(contingent.year, year)))
      .innerJoin(externalUser, eq(externalUser.id, user.primaryExternalUserId))
      .innerJoin(userRoles, eq(userRoles.usersId, user.id))
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(
         and(
            // If nothing registered contingent isPaid value is null
            or(eq(contingent.isPaid, false), isNull(contingent.isPaid)),
            eq(role.roleName, RoleName.Member)
         )
      );
};
