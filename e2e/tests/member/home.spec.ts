import { test } from "@playwright/test";

import { GataHeader } from "../../pages/GataHeader";
import { HomePage } from "../../pages/HomePage";

test.use({ storageState: "memberStorageState.json" });

test("Should show added news on the home page", async ({ page }) => {
   await page.goto("/");
   const homePage = HomePage(page);
   const header = new GataHeader(page);
   const title = "Automatisk test";
   const content = "Playwright er brukt til å lage denne nyheten";
   await homePage.addNews(title, "Beskrivelse");
   await homePage.documentPage.editContent(content);
   await header.homeLink.click();
   await homePage.assertNewsHasContent(title, content);
   await homePage.deleteNews(title);
});
