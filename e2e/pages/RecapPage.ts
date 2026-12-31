import type { Page } from "@playwright/test";

export const RecapPage = (page: Page) => {
   const linkFromHome = page.getByRole("link", { name: "Årsoppsummering", exact: true });
   const listEvents = page.getByRole("list", { name: "Arrangementer", exact: true });
   const listMembers = page.getByRole("list", { name: "Mest aktive medlemmer" });

   const listPhotos = page.getByRole("list", { name: "Mest likte bilder" });
   const fullscreen = page.getByRole("dialog");

   const getMainHeading = (year: number) => page.getByRole("heading", { name: `Gata ${year}`, exact: true });

   const chooseYear = async (year: number) => {
      await page
         .getByRole("navigation", { name: "Velg år" })
         .getByRole("link", { name: String(year) })
         .click();
   };

   return { linkFromHome, listEvents, listMembers, listPhotos, fullscreen, getMainHeading, chooseYear };
};
