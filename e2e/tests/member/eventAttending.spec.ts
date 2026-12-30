import { expect } from "@playwright/test";

import { env } from "e2e/pages/Environment";
import { EventFormPage } from "e2e/pages/EventFormPage";
import { EventPage } from "e2e/pages/EventPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";

const eventName = "Hyttetur med grunn";

test.beforeEach(async ({ memberPage }) => {
   await HomePage(memberPage).goto();
   await HomePage(memberPage).buttonCreateEvent.click();
   await EventFormPage(memberPage).fillForm({ title: eventName, description: "Ta med ski" });
   await EventFormPage(memberPage).submit();
   await expect(EventPage(memberPage).mainHeading).toHaveText(eventName);
});

test.afterEach(async ({ memberPage }) => {
   await HomePage(memberPage).goto();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
   await HomePage(memberPage).deleteAllEvents();
});

test("Should let a member say why they can't attend", async ({ memberPage, adminPage }) => {
   const eventPage = EventPage(memberPage);
   const adminEventPage = EventPage(adminPage);
   const reason = "Er på ferie i Spania";

   await test.step("Answer without a reason", async () => {
      await eventPage.saveAnswer("Kan ikke");
      await eventPage.verifyNotAttending(env.memberUsername, "");
   });

   await test.step("Add a reason that others can see", async () => {
      await eventPage.saveAnswer("Kan ikke", reason);
      await eventPage.verifyNotAttending(env.memberUsername, reason);

      await HomePage(adminPage).gotoEvent(eventName);
      await adminEventPage.verifyNotAttending(env.memberUsername, reason);
   });

   await test.step("Cancelling keeps the saved answer", async () => {
      await eventPage.buttonAnswer.click();
      await eventPage.inputReason.fill("Noe annet");
      await eventPage.selectAnswer.selectOption("Skal");
      await eventPage.dialogAnswer.getByRole("button", { name: "Avbryt" }).click();
      await expect(eventPage.dialogAnswer).toBeHidden();

      await eventPage.buttonAnswer.click();
      await expect(eventPage.selectAnswer).toHaveValue("notGoing");
      await expect(eventPage.inputReason).toHaveValue(reason);
      await eventPage.dialogAnswer.getByRole("button", { name: "Avbryt" }).click();
      await memberPage.reload();
      await eventPage.verifyNotAttending(env.memberUsername, reason);
   });

   await test.step("Changing the answer to Skal clears the reason", async () => {
      await eventPage.saveAnswer("Skal");
      await eventPage.saveAnswer("Kan ikke");
      await eventPage.verifyNotAttending(env.memberUsername, "");
   });
});
