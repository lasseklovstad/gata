import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { getLoginCodes } from "../utils/mailbox";

export class LoginPage {
   page: Page;

   constructor(page: Page) {
      this.page = page;
   }

   async goto() {
      await this.page.goto("");
      await expect(this.page.getByRole("heading", { name: "Logg inn" })).toBeVisible();
   }

   async fillPassword(username: string, password: string) {
      await this.page.getByRole("textbox", { name: "E-post" }).fill(username);
      await this.page.getByRole("textbox", { name: "Passord" }).fill(password);
      await this.page.getByRole("button", { name: "Logg inn" }).click();
   }

   async requestCode(username: string, buttonName: "Send meg en kode" | "Glemt passord?") {
      await this.page.getByRole("textbox", { name: "E-post" }).fill(username);
      await this.page.getByRole("button", { name: buttonName }).click();
   }

   async resendCode() {
      await this.page.getByRole("button", { name: "Få en ny kode" }).click();
      await expect(this.page.getByRole("status")).toContainText("Vi har sendt en ny kode");
   }

   async typeCodeFromEmail(username: string) {
      // The email is sent before the page tells about it, so the newest code is the right one
      await expect(this.page.getByRole("heading", { name: "Skriv inn koden" })).toBeVisible();
      await this.page.getByRole("textbox", { name: "Kode" }).fill(getLoginCodes(username).at(-1) ?? "");
      await this.page.getByRole("button", { name: "Fortsett" }).click();
   }

   async choosePassword(password: string) {
      await expect(this.page.getByRole("heading", { name: "Velg passord" })).toBeVisible();
      await this.page.getByRole("textbox", { name: "Nytt passord" }).fill(password);
      await this.page.getByRole("button", { name: "Lagre passord" }).click();
   }

   async loginFirstTime(username: string, password: string) {
      await this.goto();
      await this.requestCode(username, "Send meg en kode");
      await this.typeCodeFromEmail(username);
      await this.choosePassword(password);
      await this.assertIsLoggedIn();
   }

   /** Works both for new accounts and for accounts that already have a password */
   async loginAndSetPassword(username: string, password: string) {
      await this.goto();
      await this.requestCode(username, "Glemt passord?");
      await this.typeCodeFromEmail(username);
      await this.choosePassword(password);
      await this.assertIsLoggedIn();
   }

   async logout() {
      await this.page.getByRole("button", { name: "Åpne meny" }).click();
      await this.page.getByRole("menuitem", { name: "Logg ut" }).click();
      await expect(this.page.getByRole("link", { name: "Logg inn" })).toBeVisible();
   }

   async assertIsLoggedIn() {
      await expect(this.page.getByRole("button", { name: "Åpne meny" })).toBeVisible();
      await expect(this.page.getByRole("heading", { name: /(Velkommen|Nyheter)/i })).toBeVisible();
   }
}
