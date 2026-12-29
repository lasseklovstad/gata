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
      await eventPage.selectAttending.selectOption("Kan ikke");
      await expect(eventPage.inputReason).toHaveValue("");
      await eventPage.verifyNotAttending(env.memberUsername, "");
   });

   await test.step("Add a reason that others can see", async () => {
      await eventPage.saveReason(reason);
      await eventPage.verifyNotAttending(env.memberUsername, reason);
      await memberPage.reload();
      await expect(eventPage.inputReason).toHaveValue(reason);

      await HomePage(adminPage).gotoEvent(eventName);
      await adminEventPage.verifyNotAttending(env.memberUsername, reason);
   });

   await test.step("Changing the answer to Skal clears the reason", async () => {
      await eventPage.selectAttending.selectOption("Skal");
      await expect(eventPage.inputReason).toBeHidden();
      await expect(eventPage.selectAttending).toHaveValue("going");
      await eventPage.selectAttending.selectOption("Kan ikke");
      await expect(eventPage.inputReason).toHaveValue("");
      await eventPage.verifyNotAttending(env.memberUsername, "");
   });
});
