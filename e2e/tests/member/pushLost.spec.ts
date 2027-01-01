import { createECDH, randomBytes } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { env } from "e2e/pages/Environment";
import { EventFormPage } from "e2e/pages/EventFormPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";
import { getEmails } from "e2e/utils/mailbox";

const createSubscription = (endpoint: string) => ({
   endpoint,
   keys: {
      p256dh: createECDH("prime256v1").generateKeys("base64url"),
      auth: randomBytes(16).toString("base64url"),
   },
});
const gone = createSubscription("https://push.example.com/gone");
const renewed = createSubscription("https://push.example.com/renewed");

const getDialog = (page: Page) => page.getByRole("dialog", { name: "Skru på push notifikasjoner igjen?" });

/** The member's device has lost push, and finds out when the admin creates an event */
const losePush = async (memberPage: Page, adminPage: Page) => {
   const response = await memberPage.request.post("/subscribe", { data: gone });
   expect(response.ok()).toBe(true);
   await EventFormPage(adminPage).createEvent({ title: "Pils", description: "" });
};

test.beforeEach(async ({ memberPage }) => {
   // The test browser has no push service to subscribe to
   await memberPage.addInitScript((subscription) => {
      PushManager.prototype.subscribe = () => Promise.resolve(subscription as unknown as PushSubscription);
   }, renewed);
});

test.afterEach(async ({ memberPage, adminPage }) => {
   for (const data of [gone, renewed]) await memberPage.request.delete("/subscribe", { data });
   const homePage = HomePage(adminPage);
   await homePage.goto();
   await expect(homePage.memberWelcomeTitle).toBeVisible();
   await homePage.deleteAllEvents();
});

test("Should email the member and ask to turn push on again when the app is opened", async ({
   memberPage,
   adminPage,
}) => {
   await memberPage.context().grantPermissions(["notifications"]);
   const countEmails = () =>
      getEmails(env.memberUsername).filter(({ subject }) => subject.includes("push notifikasjoner")).length;
   const before = countEmails();
   await losePush(memberPage, adminPage);
   await expect.poll(countEmails).toBe(before + 1);

   await memberPage.goto("/home");
   const dialog = getDialog(memberPage);
   await expect(dialog).toBeVisible();
   const saved = memberPage.waitForRequest(
      (request) => request.method() === "POST" && request.url().includes("/subscribe")
   );
   await dialog.getByRole("button", { name: "Skru på" }).click();
   expect((await saved).postDataJSON()).toEqual(renewed);
   await expect(dialog).toBeHidden();

   await memberPage.reload();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
   await memberPage.waitForLoadState("networkidle");
   await expect(dialog).toBeHidden();
});

test("Should say why when the member has blocked notifications, and not ask again after 'Ikke nå'", async ({
   memberPage,
   adminPage,
}) => {
   await memberPage.context().clearPermissions();
   await memberPage.addInitScript(() => {
      Notification.requestPermission = () => Promise.resolve("denied");
   });
   await losePush(memberPage, adminPage);

   await memberPage.goto("/home");
   const dialog = getDialog(memberPage);
   await dialog.getByRole("button", { name: "Skru på" }).click();
   await expect(dialog).toContainText("Du har ikke gitt tillatelse til notifikasjoner.");
   await dialog.getByRole("button", { name: "Ikke nå" }).click();
   await expect(dialog).toBeHidden();

   await memberPage.reload();
   await expect(HomePage(memberPage).memberWelcomeTitle).toBeVisible();
   await memberPage.waitForLoadState("networkidle");
   await expect(dialog).toBeHidden();

   // Leave push working, so the other tests aren't asked
   await memberPage.request.post("/subscribe", { data: renewed });
});
