import { expect, type Page } from "@playwright/test";

import { HomePage } from "../../pages/HomePage";
import { testWithRoles as test } from "../../utils/fixtures";

async function gotoHydratedHome(page: Page) {
   await page.goto("/home");
   await expect(HomePage(page).memberWelcomeTitle).toBeVisible();
   // Wait until React has hydrated and attached its listeners
   await page.waitForLoadState("networkidle");
}

async function setDocumentHidden(page: Page, hidden: boolean) {
   await page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
      Object.defineProperty(document, "visibilityState", {
         value: hidden ? "hidden" : "visible",
         configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
   }, hidden);
}

test("Should show news added while the app was in the background when the user comes back", async ({
   memberPage,
   adminPage,
}) => {
   const title = "Nyhet mens appen var i bakgrunnen";
   await gotoHydratedHome(memberPage);
   await setDocumentHidden(memberPage, true);

   await HomePage(adminPage).goto();
   await HomePage(adminPage).addNews(title, "Lagt til av admin");

   await setDocumentHidden(memberPage, false);
   await expect(HomePage(memberPage).getNewsListItem(title)).toBeVisible();

   await HomePage(adminPage).goto();
   await HomePage(adminPage).deleteNews(title);
});

test("Should show a friendly retry message when a background refresh fails", async ({ memberPage }) => {
   await gotoHydratedHome(memberPage);

   await memberPage.context().setOffline(true);
   await memberPage.evaluate(() => window.dispatchEvent(new Event("focus")));
   await expect(memberPage.getByText("Fikk ikke kontakt med serveren")).toBeVisible();

   await memberPage.context().setOffline(false);
   await memberPage.getByRole("button", { name: "Prøv igjen" }).click();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
});
