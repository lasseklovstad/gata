import { expect } from "@playwright/test";

import { GataHeader } from "e2e/pages/GataHeader";
import { testWithRoles as test } from "e2e/utils/fixtures";

test("Should save the profile without choosing a new image", async ({ memberPage }) => {
   await memberPage.goto("/home");
   const header = new GataHeader(memberPage);
   const dialog = memberPage.getByRole("dialog").filter({ hasText: "Rediger profil" });
   const name = dialog.getByLabel("Navn");
   const image = dialog.getByLabel("Last opp nytt bilde");

   await header.clickMenuItem("Rediger profil");
   const originalName = await name.inputValue();
   await name.fill("Nytt navn");
   await dialog.getByRole("button", { name: "Lagre" }).click();
   await expect(dialog).toBeHidden();
   await memberPage.reload();
   await header.clickMenuItem("Rediger profil");
   await expect(name).toHaveValue("Nytt navn");

   // Choosing an image and then removing it again is the same as not choosing one
   await name.fill(originalName);
   await image.setInputFiles("public/apple-touch-icon.png");
   await expect(dialog.getByTestId("cropper")).toBeVisible();
   await image.setInputFiles([]);
   await dialog.getByRole("button", { name: "Lagre" }).click();
   await expect(dialog).toBeHidden();
   await memberPage.reload();
   await header.clickMenuItem("Rediger profil");
   await expect(name).toHaveValue(originalName);
});

test("Should upload a new profile image", async ({ memberPage }) => {
   await memberPage.goto("/home");
   const header = new GataHeader(memberPage);
   const avatar = header.menuButton.getByRole("img");
   const dialog = memberPage.getByRole("dialog").filter({ hasText: "Rediger profil" });

   await header.clickMenuItem("Rediger profil");
   await dialog.getByLabel("Last opp nytt bilde").setInputFiles("public/web-app-manifest-192x192.png");
   await expect(dialog.getByTestId("cropper")).toBeVisible();
   const uploaded = memberPage.waitForResponse(
      (response) => response.request().method() === "PUT" && response.status() === 201
   );
   await dialog.getByRole("button", { name: "Lagre" }).click();
   const uploadedUrl = (await uploaded).url().split("?")[0];
   await expect(dialog).toBeHidden();

   await memberPage.reload();
   // The avatar is only shown when the browser could load the image
   await expect(avatar).toHaveAttribute("src", uploadedUrl);
});

test("Should turn memories off and on without changing the other settings", async ({ memberPage }) => {
   await memberPage.goto("/home");
   const header = new GataHeader(memberPage);
   const dialog = memberPage.getByRole("dialog").filter({ hasText: "Rediger profil" });
   const memories = dialog.getByRole("switch", { name: "Minner" });
   const email = dialog.getByRole("switch", { name: "E-post" });

   await header.clickMenuItem("Rediger profil");
   await expect(memories).toBeChecked();
   const hadEmail = await email.isChecked();

   for (const isOn of [false, true]) {
      await memories.click();
      await dialog.getByRole("button", { name: "Lagre" }).click();
      await expect(dialog).toBeHidden();
      await memberPage.reload();
      await header.clickMenuItem("Rediger profil");
      await expect(memories).toBeChecked({ checked: isOn });
      await expect(email).toBeChecked({ checked: hadEmail });
   }
});

test("Should undo changed switches when the dialog is cancelled", async ({ memberPage }) => {
   await memberPage.goto("/home");
   const header = new GataHeader(memberPage);
   const dialog = memberPage.getByRole("dialog").filter({ hasText: "Rediger profil" });
   const memories = dialog.getByRole("switch", { name: "Minner" });
   const email = dialog.getByRole("switch", { name: "E-post" });

   await header.clickMenuItem("Rediger profil");
   const hadMemories = await memories.isChecked();
   const hadEmail = await email.isChecked();
   await memories.click();
   await email.click();
   await expect(memories).toBeChecked({ checked: !hadMemories });
   await expect(email).toBeChecked({ checked: !hadEmail });
   await dialog.getByRole("button", { name: "Avbryt" }).click();
   await expect(dialog).toBeHidden();

   await header.clickMenuItem("Rediger profil");
   await expect(memories).toBeChecked({ checked: hadMemories });
   await expect(email).toBeChecked({ checked: hadEmail });
});
