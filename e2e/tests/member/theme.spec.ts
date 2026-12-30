import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { GataHeader } from "../../pages/GataHeader";

const LIGHT = "rgb(255, 255, 255)";
const DARK = "rgb(2, 8, 23)";

const expectBackground = (page: Page, color: string) =>
   expect(page.locator("body")).toHaveCSS("background-color", color);

test("Should follow the theme of the device when logged out", async ({ page }) => {
   await page.emulateMedia({ colorScheme: "dark" });
   await page.goto("/login");
   await expectBackground(page, DARK);
   await page.emulateMedia({ colorScheme: "light" });
   await expectBackground(page, LIGHT);
});

test.describe("Logged in", () => {
   test.use({ storageState: "memberStorageState.json" });

   test("Should remember the chosen theme instead of following the device", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/home");
      const header = new GataHeader(page);

      await header.chooseTheme("Mørk");
      await expectBackground(page, DARK);
      await page.reload();
      await expectBackground(page, DARK);

      await page.emulateMedia({ colorScheme: "dark" });
      await header.chooseTheme("Lys");
      await expectBackground(page, LIGHT);
      await page.reload();
      await expectBackground(page, LIGHT);

      await header.chooseTheme("System");
      await expectBackground(page, DARK);
   });

   test("Should render the chosen theme on the server", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/home");
      await new GataHeader(page).chooseTheme("Mørk");

      const html = await (await page.request.get("/home")).text();
      expect(html).toContain('data-theme="dark"');
   });
});
