import { expect } from "@playwright/test";

import { EventPage } from "e2e/pages/EventPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";

test("Should tell how a photo becomes the cover until the event has one", async ({ memberPage }) => {
   const eventPage = EventPage(memberPage);
   const response = await memberPage.request.post("/home/new-event", {
      form: { title: "Tur uten forsidebilde", visibility: "everyone" },
   });
   const eventPath = new URL(response.url()).pathname;
   const cloudId = `${Date.now()}-cover`;

   // A file in the app itself, since uploading needs a real Azure account
   await memberPage.request.post(`${eventPath}/images`, {
      form: {
         intent: "upload-media",
         "files[0].id": cloudId,
         "files[0].type": "image/png",
         "files[0].url": "/apple-touch-icon.png",
      },
   });
   await memberPage.goto(eventPath);
   await expect(eventPage.hintCoverPhoto).toBeVisible();

   await memberPage.request.post(eventPath, { form: { intent: "likeImage", cloudId, type: "heart" } });
   await memberPage.reload();
   await expect(eventPage.mainHeading).toBeVisible();
   await expect(eventPage.hintCoverPhoto).toBeHidden();

   // An event with photos can't be deleted
   await memberPage.request.delete(`${eventPath}/images`, { form: { intent: "deleteImages", image: cloudId } });
   await memberPage.reload();
   await eventPage.deleteEvent();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
});
