import { expect } from "@playwright/test";

import { env } from "e2e/pages/Environment";
import { EventPage } from "e2e/pages/EventPage";
import { HomePage } from "e2e/pages/HomePage";
import { RecapPage } from "e2e/pages/RecapPage";
import { testWithRoles as test } from "e2e/utils/fixtures";
import { getDateInNorway } from "~/utils/date.utils";

test("Should look back on earlier years", async ({ memberPage, nonMemberPage }) => {
   const recapPage = RecapPage(memberPage);
   const eventPage = EventPage(memberPage);
   const year = Number(getDateInNorway(new Date()).slice(0, 4)) - 2;
   const title = "Hyttetur for lenge siden";
   // The calendar in the form can't go back that far
   await memberPage.request.post("/home/new-event", {
      form: { title, startDate: `${year}-06-01`, visibility: "everyone" },
   });

   await HomePage(memberPage).goto();
   await recapPage.linkFromHome.click();
   await recapPage.chooseYear(year + 1);
   await expect(recapPage.getMainHeading(year + 1)).toBeVisible();
   await expect(recapPage.listEvents.getByRole("link", { name: title })).toBeHidden();
   await recapPage.chooseYear(year);
   await expect(recapPage.getMainHeading(year)).toBeVisible();
   await recapPage.listEvents.getByRole("link", { name: title }).click();
   await expect(eventPage.mainHeading).toHaveText(title);

   await test.step("Attending counts as activity", async () => {
      await eventPage.saveAnswer("Skal");
      await memberPage.goto(`/recap/${year}`);
      await expect(recapPage.listEvents).toContainText("1 påmeldt");
      await expect(recapPage.listMembers).toContainText(env.memberUsername);
   });

   await test.step("Only members can see it", async () => {
      await nonMemberPage.goto(`/recap/${year}`);
      await expect(HomePage(nonMemberPage).nonMemberInformationText).toBeVisible();
   });

   await recapPage.listEvents.getByRole("link", { name: title }).click();
   await eventPage.deleteEvent();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
});

test("Should open the most liked photos in fullscreen", async ({ memberPage }) => {
   const recapPage = RecapPage(memberPage);
   const year = Number(getDateInNorway(new Date()).slice(0, 4)) - 2;
   const title = "Fototur for lenge siden";
   await memberPage.request.post("/home/new-event", {
      form: { title, startDate: `${year}-07-01`, visibility: "everyone" },
   });
   await memberPage.goto(`/recap/${year}`);
   const eventPath = await recapPage.listEvents.getByRole("link", { name: title }).getAttribute("href");

   // Files in the app itself, since uploading needs a real Azure account
   const cloudIds: string[] = [];
   for (const url of ["/favicon-96x96.png", "/apple-touch-icon.png"]) {
      const id = `${Date.now()}${url}`;
      cloudIds.push(id);
      await memberPage.request.post(`${eventPath}/images`, {
         form: { intent: "upload-media", "files[0].id": id, "files[0].type": "image/png", "files[0].url": url },
      });
      await memberPage.request.post(eventPath!, { form: { intent: "likeImage", cloudId: id, type: "heart" } });
   }

   await memberPage.reload();
   const image = recapPage.fullscreen.locator("img");
   await recapPage.listPhotos.getByRole("button", { name: title }).first().click();
   await expect(image).toHaveAttribute("src", "/favicon-96x96.png");
   await recapPage.fullscreen.getByRole("button", { name: "Neste bilde" }).click();
   await expect(image).toHaveAttribute("src", "/apple-touch-icon.png");
   await expect(recapPage.fullscreen.getByRole("list", { name: "Reaksjoner" })).toContainText("1");
   await recapPage.fullscreen.getByRole("button", { name: "Lukk" }).click();
   await expect(recapPage.fullscreen).toBeHidden();
   await expect(recapPage.getMainHeading(year)).toBeVisible();

   // An event with photos can't be deleted
   for (const image of cloudIds) {
      await memberPage.request.delete(`${eventPath}/images`, { form: { intent: "deleteImages", image } });
   }
   await recapPage.listEvents.getByRole("link", { name: title }).click();
   await EventPage(memberPage).deleteEvent();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
});
