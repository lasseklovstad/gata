import { devices, expect } from "@playwright/test";
import { addDays, formatDate } from "date-fns";
import { nb } from "date-fns/locale";

import { env } from "e2e/pages/Environment";
import { EventActivityPage } from "e2e/pages/EventActivityPage";
import { EventFormPage } from "e2e/pages/EventFormPage";
import { EventPage } from "e2e/pages/EventPage";
import { EventPollPage } from "e2e/pages/EventPollPage";
import { HomePage } from "e2e/pages/HomePage";

import { testWithRoles as test } from "../../utils/fixtures";

const eventName = "Gata Pils";

test.use(devices["Galaxy S5"]);

test.describe("Event polls mobile", () => {
   test.afterEach(async ({ adminPage }) => {
      const homePage = HomePage(adminPage);
      await homePage.goto();
      await expect(homePage.memberWelcomeTitle).toBeVisible();
      await homePage.deleteAllEvents();
   });
   test.beforeEach(async ({ memberPage }) => {
      await EventFormPage(memberPage).createEvent({ title: eventName, description: "" });
   });
   test("Should create poll with multiselect and verify list", async ({ memberPage, adminPage }) => {
      const eventPage = EventPage(memberPage);
      const eventPollPage = EventPollPage(memberPage);
      await eventPage.linkPolls.click();
      await expect(eventPollPage.mainHeading).toBeVisible();

      const name = "Hva skal vi drikke?";
      const options = ["Øl", "Saft", "Brus"];

      await test.step("Create poll and verify", async () => {
         await eventPollPage.buttonCreatePoll.click();
         await eventPollPage.fillForm({ name, type: "Tekst", options, canSelectMultiple: true });
         await eventPollPage.buttonSubmit.click();
         await eventPollPage.verifyPollList(name, true, options, ["0", "0", "0"], [false, false, false]);
         // Should not show table variant
         await expect(eventPollPage.getPollTableForm(name)).toBeHidden();
      });

      await test.step("Select option", async () => {
         await eventPollPage.checkListPollOption(name, true, "Saft", true);
         await eventPollPage.verifyPollList(name, true, options, ["0", "1", "0"], [false, true, false]);
         await eventPollPage.checkListPollOption(name, true, "Brus", true);
         await eventPollPage.verifyPollList(name, true, options, ["0", "1", "1"], [false, true, true]);
      });

      await test.step("Select as admin and verify result", async () => {
         const homePage = HomePage(adminPage);
         const pollActivityPage = EventActivityPage(adminPage);
         const eventPollPage = EventPollPage(adminPage);

         // Goto poll
         await homePage.gotoEvent(eventName);
         await pollActivityPage.gotoPoll(name);

         await eventPollPage.checkListPollOption(name, true, "Saft", true);
         await eventPollPage.checkListPollOption(name, true, "Øl", true);
         await eventPollPage.verifyPollList(name, true, options, ["1", "2", "1"], [true, true, false]);
         // Test uncheck
         await eventPollPage.checkListPollOption(name, true, "Saft", false);
         await eventPollPage.verifyPollList(name, true, options, ["1", "1", "1"], [true, false, false]);
      });

      await test.step("Disable poll as member", async () => {
         await memberPage.reload();
         await eventPollPage.verifyPollList(name, true, options, ["1", "1", "1"], [false, true, true]);
         await eventPollPage.editPoll(name, { isActive: false });
         await expect(memberPage.getByRole("list", { name })).toHaveAccessibleDescription("Avstemningen er avsluttet");
         await eventPollPage.verifyPollListIsDisabled(name, true);
      });
   });
   test("Should create poll with multiselect date and verify list", async ({ memberPage }) => {
      const eventPage = EventPage(memberPage);
      const eventPollPage = EventPollPage(memberPage);
      await eventPage.linkPolls.click();
      await expect(eventPollPage.mainHeading).toBeVisible();

      const name = "Når skal det skje?";
      const options = [new Date(), addDays(new Date(), 1), addDays(new Date(), 2)];
      const optionTexts = options.map((date) => formatDate(date, "dd.MMM yyyy", { locale: nb }));

      await test.step("Create poll and verify", async () => {
         await eventPollPage.buttonCreatePoll.click();
         await eventPollPage.fillForm({ name, type: "Dato", options, canSelectMultiple: true });
         await eventPollPage.buttonSubmit.click();
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "0", "0"], [false, false, false]);
         // Should not show table variant
         await expect(eventPollPage.getPollTableForm(name)).toBeHidden();
      });

      await test.step("Select option", async () => {
         await eventPollPage.checkListPollOption(name, true, optionTexts[1], true);
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "1", "0"], [false, true, false]);
         await eventPollPage.checkListPollOption(name, true, optionTexts[2], true);
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "1", "1"], [false, true, true]);
      });

      const newName = "Når skal vi spise kake?";
      await test.step("Edit poll name", async () => {
         await eventPollPage.editPoll(name, { isActive: true, name: newName });
         await expect(memberPage.getByRole("list", { name: newName })).toBeVisible();
      });

      await test.step("Delete poll name", async () => {
         await eventPollPage.deletePoll(newName);
         await expect(memberPage.getByRole("list", { name: newName })).toBeHidden();
      });
   });
   test("Should create poll with can suggest options", async ({ memberPage }) => {
      const eventPage = EventPage(memberPage);
      const eventPollPage = EventPollPage(memberPage);
      await eventPage.linkPolls.click();
      await expect(eventPollPage.mainHeading).toBeVisible();

      const name = "Når skal det skje?";
      const options = [new Date(), addDays(new Date(), 1), addDays(new Date(), 2)];
      const optionTexts = options.map((date) => formatDate(date, "dd.MMM yyyy", { locale: nb }));

      await test.step("Create poll and verify", async () => {
         await eventPollPage.buttonCreatePoll.click();
         await eventPollPage.fillForm({
            name,
            type: "Dato",
            options,
            canSelectMultiple: true,
            canAddSuggestions: true,
         });
         await eventPollPage.buttonSubmit.click();
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "0", "0"], [false, false, false]);
      });

      await test.step("Select option", async () => {
         await eventPollPage.checkListPollOption(name, true, optionTexts[1], true);
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "1", "0"], [false, true, false]);
         await eventPollPage.checkListPollOption(name, true, optionTexts[2], true);
         await eventPollPage.verifyPollList(name, true, optionTexts, ["0", "1", "1"], [false, true, true]);
      });

      await test.step("Add poll options", async () => {
         const newPollOptions = [addDays(new Date(), 3), addDays(new Date(), 6)];
         await eventPollPage.addPollOptions(name, { type: "Dato", options: newPollOptions });
         const newPollOptionTexts = [...options, ...newPollOptions].map((date) =>
            formatDate(date, "dd.MMM yyyy", { locale: nb })
         );
         await eventPollPage.verifyPollList(
            name,
            true,
            newPollOptionTexts,
            ["0", "1", "1", "0", "0"],
            [false, true, true, false, false]
         );
      });
   });
   test("Should show who voted for an option", async ({ memberPage, adminPage }) => {
      const eventPollPage = EventPollPage(memberPage);
      const adminEventPollPage = EventPollPage(adminPage);
      await EventPage(memberPage).linkPolls.click();

      const name = "Hva skal vi drikke?";
      const options = ["Øl", "Saft"];

      await test.step("Vote as member and admin", async () => {
         await eventPollPage.buttonCreatePoll.click();
         await eventPollPage.fillForm({ name, type: "Tekst", options, canSelectMultiple: true });
         await eventPollPage.buttonSubmit.click();
         await eventPollPage.checkListPollOption(name, true, "Saft", true);
         await eventPollPage.verifyPollList(name, true, options, ["0", "1"], [false, true]);

         await HomePage(adminPage).gotoEvent(eventName);
         await EventActivityPage(adminPage).gotoPoll(name);
         await adminEventPollPage.checkListPollOption(name, true, "Øl", true);
         await adminEventPollPage.verifyPollList(name, true, options, ["1", "1"], [true, false]);
         await adminEventPollPage.checkListPollOption(name, true, "Saft", true);
         await adminEventPollPage.verifyPollList(name, true, options, ["1", "2"], [true, true]);
      });

      await test.step("See voters without changing own vote", async () => {
         await memberPage.reload();
         await eventPollPage.verifyVotersInDialog(name, "Øl", [env.adminUsername]);
         await eventPollPage.verifyVotersInDialog(name, "Saft", [env.adminUsername, env.memberUsername]);
         await memberPage.reload();
         await eventPollPage.verifyPollList(name, true, options, ["1", "2"], [false, true]);
      });

      await test.step("Can close the voters after rotating the phone", async () => {
         const portrait = memberPage.viewportSize()!;
         await eventPollPage.getButtonVoters(name, "Saft").click();
         const dialog = memberPage.getByRole("dialog", { name: "Har stemt på Saft (2)" });
         await expect(dialog).toBeVisible();

         await memberPage.setViewportSize({ width: 844, height: 390 });
         await expect(eventPollPage.getPollTableForm(name)).toBeVisible();
         await dialog.getByRole("button", { name: "Lukk" }).click({ timeout: 5000 });
         await expect(dialog).toBeHidden();
         await memberPage.setViewportSize(portrait);
      });

      await test.step("See voters when poll is closed", async () => {
         await eventPollPage.editPoll(name, { isActive: false });
         await expect(memberPage.getByRole("list", { name })).toHaveAccessibleDescription("Avstemningen er avsluttet");
         await eventPollPage.verifyVotersInDialog(name, "Saft", [env.adminUsername, env.memberUsername]);
      });
   });
   test("Should not show who voted in anonymous poll", async ({ memberPage }) => {
      const eventPollPage = EventPollPage(memberPage);
      await EventPage(memberPage).linkPolls.click();

      const name = "Hvem skal betale?";
      await eventPollPage.buttonCreatePoll.click();
      await eventPollPage.fillForm({ name, type: "Tekst", options: ["Styret", "Alle"], isAnonymous: true });
      await eventPollPage.buttonSubmit.click();
      await eventPollPage.checkListPollOption(name, false, "Alle");

      const option = memberPage.getByRole("list", { name }).getByRole("listitem").filter({ hasText: "Alle" });
      await expect(option).toContainText("1");
      await expect(eventPollPage.getButtonVoters(name, "Alle")).toBeHidden();
   });
});
