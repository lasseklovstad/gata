import { expect } from "@playwright/test";

import { testWithRoles as test } from "e2e/utils/fixtures";
import { emulateInstalledApp } from "e2e/utils/installedApp";

test("Should ask to turn on push each time the installed app is opened, until told not to", async ({ memberPage }) => {
   const openApp = async () => {
      // A new page has its own sessionStorage, like when the app is opened again
      const page = await memberPage.context().newPage();
      await emulateInstalledApp(page);
      await page.goto("/home");
      return { page, dialog: page.getByRole("dialog", { name: "Vil du skru på push notifikasjoner?" }) };
   };
   /** The dialog opens after this is saved, so its absence can be checked */
   const waitUntilChecked = (page: typeof memberPage) =>
      page.waitForFunction(() => sessionStorage.getItem("push-checked"));

   const first = await openApp();
   await first.dialog.getByRole("button", { name: "Ikke nå" }).click();
   await expect(first.dialog).toBeHidden();

   const second = await openApp();
   await second.dialog.getByRole("button", { name: "Ikke spør igjen" }).click();
   await expect(second.dialog).toBeHidden();

   const third = await openApp();
   await waitUntilChecked(third.page);
   await expect(third.dialog).toBeHidden();
});
