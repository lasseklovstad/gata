import { test } from "@playwright/test";

import { env } from "../../pages/Environment";
import { MemberOverviewPage } from "../../pages/MemberOverviewPage";
import { MemberPage } from "../../pages/MemberPage";

test.use({ storageState: "adminStorageState.json" });

test("Should show who has paid contingent this year", async ({ page }) => {
   const memberOverviewPage = new MemberOverviewPage(page);
   const memberPage = new MemberPage(page);
   const year = new Date().getFullYear();

   await memberOverviewPage.goto();
   await memberOverviewPage.verifyHasPaidContingent(env.memberUsername, "member", false);

   await memberOverviewPage.gotoUser(env.memberUsername, "member");
   await memberPage.markContingentAsPaid(year, true);
   await memberOverviewPage.goto();
   await memberOverviewPage.verifyHasPaidContingent(env.memberUsername, "member", true);
   await memberOverviewPage.verifyHasPaidContingent(env.adminUsername, "admin", false);

   // Change back
   await memberOverviewPage.gotoUser(env.memberUsername, "member");
   await memberPage.markContingentAsPaid(year, false);
   await memberOverviewPage.goto();
   await memberOverviewPage.verifyHasPaidContingent(env.memberUsername, "member", false);
});
