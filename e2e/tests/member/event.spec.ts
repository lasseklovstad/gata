import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { EventFormPage } from "e2e/pages/EventFormPage";
import { EventPage } from "e2e/pages/EventPage";

import { HomePage } from "../../pages/HomePage";

test.use({ storageState: "memberStorageState.json" });

test.describe("Gata event", () => {
   test.afterEach(async ({ page }) => {
      const homePage = HomePage(page);
      await homePage.goto();
      await expect(homePage.memberWelcomeTitle).toBeVisible();
      await homePage.deleteAllEvents();
   });
   test("Should add new event", async ({ page }) => {
      const homePage = HomePage(page);
      const eventFormPage = EventFormPage(page);
      const eventPage = EventPage(page);
      const event = {
         title: "Gatapils 2024",
         description: "Vi skal på bar og drikke pils",
      };

      await homePage.goto();
      await homePage.buttonCreateEvent.click();

      // Check validation
      await eventFormPage.submit();
      await expect(eventFormPage.inputTitle).toHaveAccessibleDescription("Required");

      await eventFormPage.fillForm(event);
      await eventFormPage.submit();
      await eventPage.verifyDescription(event);
      // The event has no date yet
      await expect(eventPage.linkAddToCalendar).toBeHidden();

      const nextYear = new Date().getFullYear() + 1;
      // Edit event and cancel should reset form
      await eventPage.openMenu("Rediger");
      await eventFormPage.fillForm({
         title: "Saft123",
         description: "Jallaballa",
         startDate: new Date(nextYear, 5, 5),
         endDate: new Date(nextYear, 5, 7),
      });
      await eventFormPage.cancel();
      await eventPage.openMenu("Rediger");
      await eventFormPage.verifyForm(event);
      // Fill out form for real
      const startDate = new Date(nextYear, 5, 1);
      const newEvent = {
         title: `Sommerfest ${nextYear}`,
         description: "Vi skal grille i hagen til Ivar",
         startTime: "16:45",
         startDate,
         endDate: new Date(nextYear, 5, 3),
      };
      await eventFormPage.fillForm(newEvent);
      await eventFormPage.verifyForm(newEvent);
      await eventFormPage.submit();
      await eventPage.verifyDescription(newEvent);

      const downloadPromise = page.waitForEvent("download");
      await eventPage.linkAddToCalendar.click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toMatch(/\.ics$/);
      const file = await readFile(await download.path(), "utf-8");
      expect(file).toContain(`SUMMARY:${newEvent.title}\r\n`);
      expect(file).toContain(`DTSTART:${nextYear}0601T144500Z\r\n`);
      expect(file).toContain(`DTEND:${nextYear}0603T220000Z\r\n`);
      expect(file).toContain(`URL:${page.url()}\r\n`);
   });
});
