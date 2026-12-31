import { expect, test } from "@playwright/test";

import { env } from "../../pages/Environment";
import { MemberOverviewPage } from "../../pages/MemberOverviewPage";
import { MemberPage } from "../../pages/MemberPage";

test.use({ storageState: "adminStorageState.json" });

test("Admin can turn email on and off for a member", async ({ page }) => {
   const memberOverviewPage = new MemberOverviewPage(page);
   const memberPage = new MemberPage(page);
   await memberOverviewPage.goto();
   await memberOverviewPage.gotoUser(env.memberUsername, "member");

   for (const isOn of [true, false]) {
      const saved = page.waitForResponse((response) => response.request().method() === "POST");
      await memberPage.emailSwitch.click();
      await saved;
      await page.reload();
      await expect(memberPage.emailSwitch).toBeChecked({ checked: isOn });
   }
});
