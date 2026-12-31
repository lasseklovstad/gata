import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { EventPage } from "e2e/pages/EventPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";

const createEvent = async (page: Page, title: string) => {
   const response = await page.request.post("/home/new-event", { form: { title, visibility: "everyone" } });
   return new URL(response.url()).pathname;
};

/** Registers a file in the app itself, since uploading needs a real Azure account */
const addImage = async (page: Page, eventPath: string, url: string) => {
   const cloudId = `${Date.now()}${url}`;
   await page.request.post(`${eventPath}/images`, {
      form: { intent: "upload-media", "files[0].id": cloudId, "files[0].type": "image/png", "files[0].url": url },
   });
   return cloudId;
};

/** An event with images can't be deleted */
const deleteImagesAndEvent = async (page: Page, eventPath: string, cloudIds: string[]) => {
   for (const image of cloudIds) {
      await page.request.delete(`${eventPath}/images`, { form: { intent: "deleteImages", image } });
   }
   await page.goto(eventPath);
   await EventPage(page).deleteEvent();
   await expect(HomePage(page).memberWelcomeTitle).toBeVisible();
};

test("Should react to one image after another in fullscreen", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med reaksjoner");
   const cloudIds = [
      await addImage(memberPage, eventPath, "/apple-touch-icon.png"),
      await addImage(memberPage, eventPath, "/favicon-96x96.png"),
   ];
   const fullscreen = memberPage.getByRole("dialog");
   const heart = fullscreen.getByRole("radio", { name: "Hjerte" });
   const reactions = fullscreen.getByRole("list", { name: "Reaksjoner" });

   await memberPage.goto(`${eventPath}/images`);
   await memberPage.getByRole("button", { name: "Se bilde i fullskjerm" }).first().click();
   await heart.click();
   await expect(reactions).toContainText("1");
   await expect(heart).toBeChecked();

   await fullscreen.getByRole("button", { name: "Neste bilde" }).click();
   await expect(heart).not.toBeChecked();
   await heart.click();
   await expect(reactions).toContainText("1");

   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});
