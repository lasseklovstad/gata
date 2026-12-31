import { expect } from "@playwright/test";
import { addDays, formatDate, parseISO, subYears } from "date-fns";

import { env } from "e2e/pages/Environment";
import { EventActivityPage } from "e2e/pages/EventActivityPage";
import { EventFormPage } from "e2e/pages/EventFormPage";
import { EventPage } from "e2e/pages/EventPage";
import { EventPollPage } from "e2e/pages/EventPollPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";
import { getDateInNorway } from "~/utils/date.utils";

test.afterEach(async ({ adminPage }) => {
   const homePage = HomePage(adminPage);
   await homePage.goto();
   await expect(homePage.memberWelcomeTitle).toBeVisible();
   await homePage.deleteAllEvents();
});

test("Should answer the next event from the home page", async ({ memberPage, adminPage }) => {
   const homePage = HomePage(memberPage);
   const adminHomePage = HomePage(adminPage);
   const { createEvent } = EventFormPage(memberPage);
   // The app counts days in Norway, but CI runs in UTC
   const startDate = addDays(parseISO(getDateInNorway(new Date())), 1);
   await createEvent({ title: "Julebord", description: "", startDate: addDays(startDate, 1) });
   await createEvent({ title: "Pils", description: "", startDate, startTime: "18:00" });
   await createEvent({ title: "Hyttetur", description: "" });

   await homePage.goto();
   await expect(homePage.nextEvent.getByRole("link", { name: "Pils" })).toBeVisible();
   await expect(homePage.nextEvent).toContainText("I morgen");
   await expect(homePage.nextEvent).toContainText("kl. 18:00");
   await expect(homePage.getEventList("Kommende").getByRole("listitem")).toContainText(["Julebord"]);
   await expect(homePage.getEventList("Uten dato").getByRole("listitem")).toContainText(["Hyttetur"]);

   await test.step("Others see who is coming", async () => {
      await homePage.getAnswerButton("Kommer").click();
      await expect(homePage.nextEvent).toContainText("1 kommer");
      await adminHomePage.goto();
      await expect(adminHomePage.nextEvent.getByRole("list", { name: "Personer som kommer" })).toBeVisible();
      await expect(adminHomePage.getAnswerButton("Kommer")).toHaveAttribute("aria-pressed", "false");
   });

   await test.step("Choosing the same answer again keeps the reason", async () => {
      const eventPage = EventPage(memberPage);
      await homePage.gotoEvent("Pils");
      await eventPage.saveAnswer("Kan ikke", "Er på ferie");
      await homePage.goto();
      await expect(homePage.getAnswerButton("Kan ikke")).toHaveAttribute("aria-pressed", "true");
      await expect(homePage.nextEvent).toContainText("Ingen har sagt at de kommer enda");
      await memberPage.waitForLoadState("networkidle");
      await homePage.getAnswerButton("Kan ikke").click();
      await homePage.gotoEvent("Pils");
      await eventPage.verifyNotAttending(env.memberUsername, "Er på ferie");
   });
});

test("Should link to recent posts and polls from the home page", async ({ memberPage, adminPage }) => {
   const homePage = HomePage(adminPage);
   const pollPage = EventPollPage(memberPage);
   await EventFormPage(memberPage).createEvent({ title: "Hyttetur", description: "" });
   await EventActivityPage(memberPage).createNewPost("Hvem kan kjøre?");
   await EventPage(memberPage).linkPolls.click();
   await pollPage.buttonCreatePoll.click();
   await pollPage.fillForm({ name: "Hva skal vi spise?", type: "Tekst", options: ["Taco", "Pizza"] });
   await pollPage.buttonSubmit.click();
   await expect(pollPage.getPollTableForm("Hva skal vi spise?")).toBeVisible();

   await homePage.goto();
   await homePage.listActivity.getByRole("link", { name: "Hva skal vi spise?" }).click();
   await expect(EventPollPage(adminPage).getPollTableForm("Hva skal vi spise?")).toBeVisible();

   await homePage.goto();
   await homePage.listActivity.getByRole("link", { name: "Hvem kan kjøre?" }).click();
   await expect(EventActivityPage(adminPage).getPostListItem("Hvem kan kjøre?")).toBeVisible();
});

test("Should find past events in the archive", async ({ memberPage }) => {
   const homePage = HomePage(memberPage);
   const title = "Fjorårets sommerfest";
   // The calendar in the form can't go back to last year
   await memberPage.request.post("/home/new-event", {
      form: { title, startDate: formatDate(subYears(new Date(), 1), "yyyy-MM-dd"), visibility: "everyone" },
   });

   await homePage.goto();
   await expect(homePage.memberWelcomeTitle).toBeVisible();
   await expect(homePage.getEventLink(title)).toBeHidden();
   await homePage.linkPastEvents.click();
   await homePage.listPastEvents.getByRole("link", { name: title }).click();
   await expect(EventPage(memberPage).mainHeading).toHaveText(title);
   await EventPage(memberPage).deleteEvent();
   await expect(homePage.memberWelcomeTitle).toBeVisible();
});
