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
