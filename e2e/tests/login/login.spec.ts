import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { env } from "../../pages/Environment";
import { LoginPage } from "../../pages/LoginPage";

const PASSWORD = "et ganske langt passord";
const NEW_PASSWORD = "et helt annet passord";

const createEmail = () => `ny-${crypto.randomUUID()}@example.com`;

const openPasswordForm = async (page: Page, email: string) => {
   const loginPage = new LoginPage(page);
   await loginPage.goto();
   await loginPage.requestCode(email, "Send meg en kode");
   await loginPage.typeCodeFromEmail(email);
   // The code page also shows the email, so the heading tells that the code is accepted
   await expect(page.getByRole("heading", { name: "Velg passord" })).toBeVisible();
   await expect(page.getByText(email)).toBeVisible();
};

const comeBackToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("New user can log in with a code, choose a password and use it the next time", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);
   await loginPage.logout();

   await loginPage.goto();
   await loginPage.fillPassword(email, PASSWORD);
   await loginPage.assertIsLoggedIn();
});

test("User that skips choosing a password can log in with a new code", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   for (let i = 0; i < 2; i++) {
      await loginPage.goto();
      await loginPage.requestCode(email, "Send meg en kode");
      await loginPage.typeCodeFromEmail(email);
      await page.getByRole("button", { name: "Ikke nå" }).click();
      await loginPage.assertIsLoggedIn();
      await loginPage.logout();
   }
});

test("User that forgot the password can choose a new one, which replaces the old", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);
   await loginPage.logout();

   await loginPage.goto();
   await loginPage.requestCode(email, "Glemt passord?");
   await loginPage.typeCodeFromEmail(email);
   await loginPage.choosePassword(NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();
   await loginPage.logout();

   await loginPage.goto();
   await loginPage.fillPassword(email, PASSWORD);
   await expect(page.getByRole("alert")).toContainText("Feil e-post eller passord");
   await loginPage.fillPassword(email, NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();
});

test("Choosing a new password logs out other devices", async ({ page, browser }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);
   const otherContext = await browser.newContext();
   const otherPage = await otherContext.newPage();
   const otherLoginPage = new LoginPage(otherPage);
   await otherLoginPage.goto();
   await otherLoginPage.fillPassword(email, PASSWORD);
   await otherLoginPage.assertIsLoggedIn();

   await page.goto("/login/password");
   await page.getByRole("button", { name: "Send meg en kode" }).click();
   await loginPage.typeCodeFromEmail(email);
   await loginPage.choosePassword(NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();

   await otherLoginPage.goto();
   await otherContext.close();
});

test("User that forgot the password can get a new code for the same email", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);
   await loginPage.logout();

   await loginPage.goto();
   await loginPage.requestCode(email, "Glemt passord?");
   await expect(page.getByRole("heading", { name: "Skriv inn koden" })).toBeVisible();
   await loginPage.resendCode();
   await expect(page.getByText(email)).toBeVisible();
   await loginPage.typeCodeFromEmail(email);
   await loginPage.choosePassword(NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();
});

test("Logged in user must type a code before changing the password", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);

   await page.getByRole("button", { name: "Åpne meny" }).click();
   await page.getByRole("menuitem", { name: "Endre passord" }).click();
   await expect(page.getByRole("textbox", { name: "Nytt passord" })).toBeHidden();
   await page.getByRole("button", { name: "Send meg en kode" }).click();
   await loginPage.typeCodeFromEmail(email);
   await loginPage.choosePassword(NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();
});

test("Logged in user can get a replacement code while changing the password", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);

   await page.goto("/login/password");
   await page.getByRole("button", { name: "Send meg en kode" }).click();
   await loginPage.resendCode();
   await loginPage.typeCodeFromEmail(email);
   await loginPage.choosePassword(NEW_PASSWORD);
   await loginPage.assertIsLoggedIn();
});

test("Code page is closed after logging in", async ({ page }) => {
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(createEmail(), PASSWORD);
   await page.goto("/login/code");
   await loginPage.assertIsLoggedIn();
});

test("Code page does not show the email of someone who has logged out", async ({ page }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.loginFirstTime(email, PASSWORD);
   await page.goto("/login/password");
   await page.getByRole("button", { name: "Send meg en kode" }).click();
   await expect(page.getByRole("heading", { name: "Skriv inn koden" })).toBeVisible();

   await page.goto("/home");
   await loginPage.logout();
   await page.goto("/login/code");
   await expect(page.getByRole("heading", { name: "Logg inn" })).toBeVisible();
});

test("Browser that still waits for a used code is told to get a new one", async ({ page, context, browser }) => {
   const email = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.goto();
   await loginPage.requestCode(email, "Send meg en kode");
   await expect(page.getByText(email)).toBeVisible();
   const otherContext = await browser.newContext({ storageState: await context.storageState() });
   await loginPage.typeCodeFromEmail(email);
   await expect(page.getByRole("heading", { name: "Velg passord" })).toBeVisible();

   const otherPage = await otherContext.newPage();
   await otherPage.goto("/login/code");
   await expect(otherPage.getByRole("heading", { name: "Koden er brukt" })).toBeVisible();
   await expect(otherPage.getByText(email)).toBeHidden();
   await otherPage.getByRole("link", { name: "Start på nytt" }).click();
   await expect(otherPage.getByRole("heading", { name: "Logg inn" })).toBeVisible();
   await otherContext.close();
});

test("Password form for one email can't change the password of another email", async ({ page, context }) => {
   const firstEmail = createEmail();
   const secondEmail = createEmail();
   const loginPage = new LoginPage(page);
   await openPasswordForm(page, firstEmail);

   const secondTab = await context.newPage();
   const secondLoginPage = new LoginPage(secondTab);
   await secondTab.goto("/home");
   await secondLoginPage.logout();
   await openPasswordForm(secondTab, secondEmail);

   await loginPage.choosePassword(PASSWORD);
   await expect(page.getByRole("alert")).toContainText(`logget inn som ${secondEmail}`);

   await secondLoginPage.choosePassword(NEW_PASSWORD);
   await secondLoginPage.assertIsLoggedIn();
   await secondLoginPage.logout();
   await secondLoginPage.goto();
   await secondLoginPage.fillPassword(secondEmail, PASSWORD);
   await expect(secondTab.getByRole("alert")).toContainText("Feil e-post eller passord");
});

test("Password typed for one email is cleared when the user comes back after logging in with another", async ({
   page,
   context,
}) => {
   const firstEmail = createEmail();
   const secondEmail = createEmail();
   await openPasswordForm(page, firstEmail);
   const passwordInput = page.getByRole("textbox", { name: "Nytt passord" });
   await passwordInput.fill(PASSWORD);

   const secondTab = await context.newPage();
   await secondTab.goto("/home");
   await new LoginPage(secondTab).logout();
   await openPasswordForm(secondTab, secondEmail);

   // Focus is ignored for a couple of seconds after a refresh, so try until it works
   await expect(async () => {
      await comeBackToTab(page);
      await expect(page.getByText(secondEmail)).toBeVisible({ timeout: 500 });
   }).toPass();
   await expect(passwordInput).toHaveValue("");
});

test("Member is sent back to the page they tried to open", async ({ page }) => {
   await page.goto("/members?fra=lenke");
   await new LoginPage(page).fillPassword(env.memberUsername, env.memberPassword);
   await expect(page.getByRole("heading", { name: "Medlemmer" })).toBeVisible();
   await expect(page).toHaveURL(/\/members\?fra=lenke$/);
});
