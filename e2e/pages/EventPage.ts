import { expect, type Page } from "@playwright/test";
import { formatDate } from "date-fns";
import { nb } from "date-fns/locale";

import { ConfirmModal } from "./ConfirmModal";
import type { GataEventForm } from "./EventFormPage";

export const EventPage = (page: Page) => {
   const mainHeading = page.getByRole("heading", { level: 1 });
   const regionDescription = page.getByRole("region", { name: "Beskrivelse" });
   const hintCoverPhoto = page.getByText("Bildet med flest ❤️ under Media blir forsidebilde");
   const menuEvent = page.getByRole("button", { name: "Åpne meny for arrangement" });
   const linkPolls = page.getByRole("link", { name: "Avstemninger" });
   const buttonSelectOrganizers = page.getByRole("button", { name: "Velg arrangører" });

   const linkAddToCalendar = page.getByRole("link", { name: "Legg til i kalender" });

   const buttonAnswer = page.getByRole("button", { name: /^(Si ifra om du kommer|Endre svar)/ });
   const dialogAnswer = page.getByRole("dialog", { name: "Kommer du?" });
   const selectAnswer = dialogAnswer.getByRole("combobox", { name: "Svar" });
   const inputReason = dialogAnswer.getByRole("textbox", { name: "Hvorfor kan du ikke?" });

   const saveAnswer = async (answer: "Skal" | "Kan ikke", reason?: string) => {
      await buttonAnswer.click();
      await selectAnswer.selectOption(answer);
      if (reason) {
         await inputReason.fill(reason);
      }
      await dialogAnswer.getByRole("button", { name: "Lagre" }).click();
      await expect(dialogAnswer).toBeHidden();
      await expect(buttonAnswer).toHaveAccessibleName(`Endre svar: ${answer}`);
   };

   const verifyNotAttending = async (userName: string, reason: string) => {
      await page.getByRole("button", { name: "Se deltakere som deltar" }).click();
      const dialog = page.getByRole("dialog", { name: "Deltakere som deltar" });
      // The whole text, so this fails if a reason is shown when none is expected
      await expect(dialog.getByRole("list", { name: "Kan ikke" }).getByRole("listitem")).toHaveText(
         `${userName}${reason}`
      );
      await dialog.getByRole("button", { name: "Lukk" }).click();
      await expect(dialog).toBeHidden();
   };

   const deleteEvent = async () => {
      await openMenu("Slett");
      const confirmDialog = new ConfirmModal(page);
      await confirmDialog.confirm();
   };

   const openMenu = async (menuItemName: "Slett" | "Rediger") => {
      await menuEvent.click();
      await page.getByRole("menuitem", { name: menuItemName }).click();
   };

   const selectOrganizers = async (name: string) => {
      await buttonSelectOrganizers.click();
      const option = page.getByRole("option", { name });
      await expect(option).toBeVisible();
      const isSelected = (await option.getAttribute("aria-selected")) === "true";
      await option.click();
      await expect(option).toHaveAttribute("aria-selected", isSelected ? "false" : "true");
      await page.keyboard.press("Escape");
   };

   const verifyDescription = async ({ title, description, startDate, startTime, endDate }: GataEventForm) => {
      await expect(mainHeading).toHaveText(title);
      await expect(regionDescription).toContainText(description);
      if (startDate) {
         const startDateFormated = formatDate(startDate, "PPPP", { locale: nb });
         await expect(regionDescription).toContainText(`Startdato: ${startDateFormated}`);
      }
      if (endDate) {
         const endDateFormated = formatDate(endDate, "PPPP", { locale: nb });
         await expect(regionDescription).toContainText(`Sluttdato: ${endDateFormated}`);
      }
      if (startTime) {
         await expect(regionDescription).toContainText(`Tidspunkt: ${startTime}`);
      }
   };

   return {
      mainHeading,
      regionDescription,
      hintCoverPhoto,
      deleteEvent,
      openMenu,
      verifyDescription,
      linkPolls,
      selectOrganizers,
      linkAddToCalendar,
      buttonAnswer,
      dialogAnswer,
      selectAnswer,
      inputReason,
      saveAnswer,
      verifyNotAttending,
   };
};
