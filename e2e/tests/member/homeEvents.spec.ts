import { expect } from "@playwright/test";
import { addDays, formatDate, parseISO, subYears } from "date-fns";

import { DocumentPage } from "e2e/pages/DocumentPage";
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

test("Should link to recent news and documents from the home page", async ({ memberPage, adminPage }) => {
   const homePage = HomePage(memberPage);
   const adminHomePage = HomePage(adminPage);
   const adminDocumentPage = new DocumentPage(adminPage);
   await adminHomePage.goto();
   await adminHomePage.addNews("Ny nettside", "Beskrivelse");
   await adminPage.goto("/report/new");
   await adminHomePage.addNewsModal.fillForm("Vedtekter", "Regler for Gata");
   await adminDocumentPage.validateTitleAndDescription("Vedtekter", "Regler for Gata");

   // Too small to show the news without scrolling
   await memberPage.setViewportSize({ width: 1000, height: 300 });
   await homePage.goto();
   await expect(homePage.getNewsListItem("Ny nettside")).not.toBeInViewport();
   await homePage.listActivity.getByRole("link", { name: "Ny nettside" }).click();
   await expect(homePage.getNewsListItem("Ny nettside")).toBeInViewport();

   await homePage.listActivity.getByRole("link", { name: "Vedtekter" }).click();
   await new DocumentPage(memberPage).validateTitleAndDescription("Vedtekter", "Regler for Gata");

   await adminDocumentPage.deleteDocument();
   await expect(adminPage.getByRole("heading", { name: "Aktuelle dokumenter" })).toBeVisible();
   await adminHomePage.goto();
   await adminHomePage.deleteNews("Ny nettside");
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

test("Should open the photos of an event from the same day two years ago", async ({ memberPage }) => {
   const homePage = HomePage(memberPage);
   const title = "Julebordet for to år siden";
   const startDate = formatDate(subYears(parseISO(getDateInNorway(new Date())), 2), "yyyy-MM-dd");
   const response = await memberPage.request.post("/home/new-event", {
      form: { title, startDate, visibility: "everyone" },
   });
   const eventPath = new URL(response.url()).pathname;
   const cloudId = `${Date.now()}-memory`;
   // A file in the app itself, which is faster than uploading
   await memberPage.request.post(`${eventPath}/images`, {
      form: {
         intent: "upload-media",
         "files[0].id": cloudId,
         "files[0].type": "image/png",
         "files[0].url": "/apple-touch-icon.png",
      },
   });

   await homePage.goto();
   await expect(homePage.listMemories.getByRole("listitem")).toContainText(["2 år siden"]);
   await homePage.listMemories.getByRole("link", { name: title }).click();
   await expect(memberPage).toHaveURL(`${eventPath}/images`);
   await expect(EventPage(memberPage).mainHeading).toHaveText(title);

   // An event with photos can't be deleted
   await memberPage.request.delete(`${eventPath}/images`, { form: { intent: "deleteImages", image: cloudId } });
   await memberPage.goto(eventPath);
   await EventPage(memberPage).deleteEvent();
   await expect(homePage.memberWelcomeTitle).toBeVisible();
});
