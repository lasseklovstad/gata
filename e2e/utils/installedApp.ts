import type { Page } from "@playwright/test";

/** Playwright can't emulate display-mode */
export const emulateInstalledApp = (page: Page) =>
   page.addInitScript(() => {
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query) => matchMedia(query === "(display-mode: standalone)" ? "all" : query);
   });

/** For tests about something else than push */
export const neverAskForPush = (page: Page) => page.addInitScript(() => localStorage.setItem("push-never-ask", "true"));
