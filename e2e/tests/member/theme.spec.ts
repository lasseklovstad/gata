import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { EventFormPage } from "../../pages/EventFormPage";
import { GataHeader } from "../../pages/GataHeader";
import { HomePage } from "../../pages/HomePage";

const LIGHT = "rgb(255, 255, 255)";
const DARK = "rgb(2, 8, 23)";

const expectBackground = (page: Page, color: string) =>
   expect(page.locator("body")).toHaveCSS("background-color", color);

test("Should follow the theme of the device when logged out", async ({ page }) => {
   await page.emulateMedia({ colorScheme: "dark" });
   await page.goto("/login");
   await expectBackground(page, DARK);
   await page.emulateMedia({ colorScheme: "light" });
   await expectBackground(page, LIGHT);
});

test.describe("Logged in", () => {
   test.use({ storageState: "memberStorageState.json" });

   test("Should remember the chosen theme instead of following the device", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/home");
      const header = new GataHeader(page);

      await header.chooseTheme("Mørk");
      await expectBackground(page, DARK);
      await page.reload();
      await expectBackground(page, DARK);

      await page.emulateMedia({ colorScheme: "dark" });
      await header.chooseTheme("Lys");
      await expectBackground(page, LIGHT);
      await page.reload();
      await expectBackground(page, LIGHT);

      await header.chooseTheme("System");
      await expectBackground(page, DARK);
   });

   test("Should render the chosen theme on the server", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/home");
      await new GataHeader(page).chooseTheme("Mørk");

      const html = await (await page.request.get("/home")).text();
      expect(html).toContain('data-theme="dark"');
   });

   test("Should keep unsaved text when the theme is changed without a connection", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      const homePage = HomePage(page);
      await homePage.goto();
      await homePage.buttonCreateEvent.click();
      await EventFormPage(page).fillForm({ title: "Tematest", description: "Test av tema" });
      await EventFormPage(page).submit();
      const message = page.getByPlaceholder("Tag folk med @");
      await message.fill("Ikke lagret ennå");

      const header = new GataHeader(page);
      await page.context().setOffline(true);
      const failed = page.waitForEvent("requestfailed", (request) => /api\/theme|__manifest/.test(request.url()));
      await header.menuButton.click();
      await page.getByRole("menuitemradio", { name: "Mørk" }).click();
      await failed;
      await expectBackground(page, DARK);

      // Changing it again shows that the page still works, and not only that it hasn't been replaced yet
      await page.context().setOffline(false);
      await header.chooseTheme("Lys");
      await expectBackground(page, LIGHT);
      await expect(message).toHaveValue("Ikke lagret ennå");

      await homePage.goto();
      await homePage.deleteAllEvents();
   });

   test("Should keep the chosen theme when the server can't be reached", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/home");
      await new GataHeader(page).chooseTheme("Mørk");
      await page.waitForLoadState("networkidle");

      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(page.getByText("Fikk ikke kontakt med serveren")).toBeVisible();
      await expectBackground(page, DARK);
   });

   test("Should show readable pull to refresh text in dark mode in the installed app", async ({ page }) => {
      // Playwright can't emulate display-mode
      await page.addInitScript(() => {
         const matchMedia = window.matchMedia.bind(window);
         window.matchMedia = (query) => matchMedia(query === "(display-mode: standalone)" ? "all" : query);
      });
      await page.goto("/home");
      await new GataHeader(page).chooseTheme("Mørk");

      await page.evaluate(() => {
         const touch = (type: string, screenY: number) => {
            const touches = [new Touch({ identifier: 1, target: document.body, screenY })];
            document.body.dispatchEvent(new TouchEvent(type, { touches, bubbles: true, cancelable: true }));
         };
         touch("touchstart", 0);
         touch("touchmove", 50);
         touch("touchmove", 100);
      });
      const mutedForeground = "rgb(148, 163, 184)";
      await expect(page.getByText("Dra for å laste inn på nytt")).toHaveCSS("color", mutedForeground);
      await expect(page.locator(".ptr--icon")).toHaveCSS("color", mutedForeground);
   });
});
