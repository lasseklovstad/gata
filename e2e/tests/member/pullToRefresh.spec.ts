import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { EventPage } from "e2e/pages/EventPage";
import { testWithRoles as test } from "e2e/utils/fixtures";
import { drag } from "e2e/utils/touch";

const openInstalledApp = async (page: Page) => {
   // Playwright can't emulate display-mode
   await page.addInitScript(() => {
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query) => matchMedia(query === "(display-mode: standalone)" ? "all" : query);
   });
   await page.goto("/home");
   await page.waitForLoadState("networkidle");
};

const pullDown = (page: Page, y: number) => drag(page, { x: 0, y, start: { x: 300, y: 200 } });

test("Should load the page again after a short pull in the installed app", async ({ memberPage }) => {
   await openInstalledApp(memberPage);
   const reload = memberPage.waitForEvent("load", { timeout: 5000 });
   await pullDown(memberPage, 100);
   await reload;
});

test("Should load the page again when pulling while the page bounces on iPhone", async ({ memberPage }) => {
   await openInstalledApp(memberPage);
   // Only Safari scrolls past the top
   await memberPage.evaluate(() => Object.defineProperty(window, "scrollY", { value: -5 }));
   const reload = memberPage.waitForEvent("load", { timeout: 5000 });
   await pullDown(memberPage, 200);
   await reload;
});

test("Should not load the page again when dragging down to read the start of a long text", async ({ memberPage }) => {
   const response = await memberPage.request.post("/home/new-event", {
      form: { title: "Tur med lang melding", visibility: "everyone" },
   });
   const eventPath = new URL(response.url()).pathname;
   // Tall enough to show the text field without scrolling the page, since a pull only starts at the top
   await memberPage.setViewportSize({ width: 800, height: 1800 });
   await openInstalledApp(memberPage);
   await memberPage.locator(`a[href^="${eventPath}"]`).first().click();
   const message = memberPage.getByLabel("Nytt innlegg");
   const text = Array.from({ length: 40 }, (_, line) => `Linje ${line}`).join("\n");
   await message.fill(text);
   await message.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
   });
   expect(await memberPage.evaluate(() => window.scrollY)).toBe(0);
   let hasReloaded = false;
   memberPage.on("load", () => (hasReloaded = true));
   const box = (await message.boundingBox())!;

   await drag(memberPage, { x: 0, y: 200, start: { x: box.x + 50, y: box.y + 20 } });
   // A refresh happens a moment after the finger is lifted
   await memberPage.waitForTimeout(1500);
   expect(hasReloaded).toBe(false);

   await memberPage.goto(eventPath);
   await EventPage(memberPage).deleteEvent();
});
