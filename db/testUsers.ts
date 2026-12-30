import "dotenv/config";
import { eq } from "drizzle-orm";

import { setPassword } from "~/.server/db/password";
import { findExternalUserForLogin, insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { RoleName } from "~/utils/roleUtils";

import { db } from "./config.server";
import { role, userRoles } from "./schema";

// Shorter than the app allows when choosing a password, so it's quick to type when testing by hand
const PASSWORD = "gata";

const setUpTestUser = async (email: string, isAdmin: boolean) => {
   const existing = await findExternalUserForLogin(email);
   if (existing === "conflict") {
      throw new Error(`${email} belongs to several users`);
   }
   if (!existing?.userId) {
      const id = existing?.id ?? `email|${crypto.randomUUID()}`;
      await insertOrUpdateExternalUser({ id, email, name: undefined, photo: undefined });
      const userId = await insertUser(id, RoleName.Member);
      if (isAdmin) {
         const [adminRole] = await db.select().from(role).where(eq(role.roleName, RoleName.Admin));
         await db.insert(userRoles).values({ usersId: userId, roleId: adminRole.id });
      }
   }
   await setPassword(email, PASSWORD);
   console.log(`${email} / ${PASSWORD}`);
};

// Fly sets this on its servers
if (process.env.FLY_APP_NAME) {
   throw new Error("Test users have a weak password and must never be added in production");
}

await setUpTestUser("admin@gataersamla.no", true);
await setUpTestUser("medlem@gataersamla.no", false);
