import type { Page } from "@playwright/test";

import { env } from "../pages/Environment";
import { MemberOverviewPage } from "../pages/MemberOverviewPage";
import { MemberPage } from "../pages/MemberPage";

/** Skips what is already done, so the setup can run again on the same database */
export const setupUserRoles = async (page: Page, addMemberRoleToAdmin: boolean) => {
   const memberOverview = new MemberOverviewPage(page);
   const memberPage = new MemberPage(page);
   await memberOverview.goto();

   // Add member
   if (await memberOverview.isUserInList(env.memberUsername, "loggedIn")) {
      await memberOverview.addUser(env.memberUsername);
   }
   if (await memberOverview.isUserInList(env.memberUsername, "notMember")) {
      await memberOverview.gotoUser(env.memberUsername, "notMember");
      await memberPage.addRole("Medlem");
   }

   if (addMemberRoleToAdmin) {
      // Add member to admin as well
      await memberOverview.goto();
      await memberOverview.gotoUser(env.adminUsername, "admin");
      await memberPage.addRoleIfMissing("Medlem");
   }
   await memberOverview.goto();

   await memberOverview.verifyUsersInList(env.memberUsername, "member");
   await memberOverview.verifyUsersInList(env.nonMemberUsername, "loggedIn");
};
