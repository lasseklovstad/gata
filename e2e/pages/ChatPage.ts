import { expect, type Page } from "@playwright/test";

export const ChatPage = (page: Page) => {
   const heading = page.getByRole("heading", { name: "Prat" });
   const inputMessage = page.getByRole("combobox", { name: "Melding" });
   const buttonSend = page.getByRole("button", { name: "Send", exact: true });
   const selectedImages = page.getByRole("list", { name: "Valgte bilder" }).getByRole("listitem");
   const scrollArea = page.locator("[data-no-pull-to-refresh]");

   const goto = async () => {
      await page.goto("/chat");
      await expect(heading).toBeVisible();
      // Wait until React has hydrated, since the form only works with JavaScript
      await expect(async () => {
         await inputMessage.fill("x");
         await expect(buttonSend).toBeEnabled({ timeout: 500 });
      }).toPass();
      await inputMessage.fill("");
   };

   const getMessage = (text: string) =>
      page.getByRole("list", { name: "Meldinger" }).getByRole("listitem").filter({ hasText: text }).last();

   const send = async (text: string) => {
      await inputMessage.fill(text);
      await inputMessage.press("Enter");
      await expect(getMessage(text)).toBeVisible();
      await expect(inputMessage).toHaveValue("");
   };

   const reply = async (text: string, answer: string) => {
      await getMessage(text).hover();
      await getMessage(text).getByRole("button", { name: "Svar" }).click();
      await send(answer);
   };

   const react = async (text: string, type: "Hjerte") => {
      await getMessage(text).hover();
      await getMessage(text).getByRole("button", { name: "Liker" }).click();
      await page.getByRole("radio", { name: type }).click();
   };

   const pickImages = async (files: string[]) => {
      await page.getByLabel("Velg bilder").setInputFiles(files);
      await expect(selectedImages).toHaveCount(files.length);
   };

   return {
      heading,
      inputMessage,
      buttonSend,
      selectedImages,
      scrollArea,
      goto,
      getMessage,
      send,
      reply,
      react,
      pickImages,
   };
};
