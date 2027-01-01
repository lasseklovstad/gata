import { and, eq, exists } from "drizzle-orm";

import { db } from "db/config.server";
import { role, user, userRoles } from "db/schema";
import { RoleName } from "~/utils/roleUtils";

/** A condition for queries with `user`. Doesn't repeat a user who has the role twice, like a join does. */
export const isMember = exists(
   db
      .select({ userId: userRoles.usersId })
      .from(userRoles)
      .innerJoin(role, eq(role.id, userRoles.roleId))
      .where(and(eq(userRoles.usersId, user.id), eq(role.roleName, RoleName.Member)))
);

export const getRoles = async () => {
   return await db.query.role.findMany();
};

export const insertRole = async (roleId: string, usersId: string) => {
   await db.insert(userRoles).values({ roleId, usersId });
};

export const deleteRole = async (roleId: string, userId: string) => {
   await db.delete(userRoles).where(and(eq(userRoles.roleId, roleId), eq(userRoles.usersId, userId)));
};
