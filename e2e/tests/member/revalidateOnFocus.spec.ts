import { expect, test, type Page } from "@playwright/test";

import { HomePage } from "../../pages/HomePage";

test.use({ storageState: "memberStorageState.json" });

const isDataRequest = (url: URL) => url.pathname.endsWith(".data");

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

test("Should not fetch data when the app is sent to the background", async ({ page }) => {
   await gotoHydratedHome(page);

   const dataRequests: string[] = [];
   page.on("request", (request) => {
      if (isDataRequest(new URL(request.url()))) dataRequests.push(request.url());
   });

   await setDocumentHidden(page, true);
   await page.waitForTimeout(500);
   expect(dataRequests).toEqual([]);

   await setDocumentHidden(page, false);
   await expect.poll(() => dataRequests.length).toBe(1);
});

test("Should show a friendly retry message when a background refresh fails", async ({ page }) => {
   await gotoHydratedHome(page);

   await page.route(isDataRequest, (route) => route.abort("failed"));
   await page.evaluate(() => window.dispatchEvent(new Event("focus")));

   await expect(page.getByText("Fikk ikke kontakt med serveren")).toBeVisible();
   await expect(page.getByText("The stack trace is:")).toBeHidden();

   await page.unroute(isDataRequest);
   await page.getByRole("button", { name: "Prøv igjen" }).click();
   await expect(HomePage(page).memberWelcomeTitle).toBeVisible();
});
