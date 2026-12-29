import { expect, test } from "@playwright/test";

import { env } from "../../pages/Environment";
import { LoginPage } from "../../pages/LoginPage";

const PASSWORD = "et ganske langt passord";
const NEW_PASSWORD = "et helt annet passord";

const createEmail = () => `ny-${crypto.randomUUID()}@example.com`;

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

test("Password form for one email can't change the password of another email", async ({ page, context }) => {
   const firstEmail = createEmail();
   const secondEmail = createEmail();
   const loginPage = new LoginPage(page);
   await loginPage.goto();
   await loginPage.requestCode(firstEmail, "Send meg en kode");
   await loginPage.typeCodeFromEmail(firstEmail);
   await expect(page.getByText(firstEmail)).toBeVisible();

   const secondTab = await context.newPage();
   const secondLoginPage = new LoginPage(secondTab);
   await secondTab.goto("/home");
   await secondLoginPage.logout();
   await secondLoginPage.goto();
   await secondLoginPage.requestCode(secondEmail, "Send meg en kode");
   await secondLoginPage.typeCodeFromEmail(secondEmail);
   await expect(secondTab.getByText(secondEmail)).toBeVisible();

   await loginPage.choosePassword(PASSWORD);
   await expect(page.getByRole("alert")).toContainText(`logget inn som ${secondEmail}`);

   await secondLoginPage.choosePassword(NEW_PASSWORD);
   await secondLoginPage.assertIsLoggedIn();
   await secondLoginPage.logout();
   await secondLoginPage.goto();
   await secondLoginPage.fillPassword(secondEmail, PASSWORD);
   await expect(secondTab.getByRole("alert")).toContainText("Feil e-post eller passord");
});

test("Member is sent back to the page they tried to open", async ({ page }) => {
   await page.goto("/members?fra=lenke");
   await new LoginPage(page).fillPassword(env.memberUsername, env.memberPassword);
   await expect(page.getByRole("heading", { name: "Medlemmer" })).toBeVisible();
   await expect(page).toHaveURL(/\/members\?fra=lenke$/);
});
