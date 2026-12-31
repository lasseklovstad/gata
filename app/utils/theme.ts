import { createContext, useContext, useSyncExternalStore } from "react";
import { href } from "react-router";
import { z } from "zod";

export const themeSchema = z.enum(["system", "light", "dark"]);
export type Theme = z.infer<typeof themeSchema>;

/** The theme from the cookie. Set in entry.server.tsx, so it's also there when a loader fails */
export const ServerThemeContext = createContext<Theme>("system");

// Kept outside React Router, since it clears the loader data when a loader fails.
// Starts with what the server rendered, because scripts can't read the cookie.
let clientTheme =
   typeof document === "undefined"
      ? undefined
      : themeSchema.catch("system").parse(document.documentElement.dataset.theme);
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
   listeners.add(listener);
   return () => {
      listeners.delete(listener);
   };
};

export const useTheme = (): Theme => {
   const serverTheme = useContext(ServerThemeContext);
   const getSnapshot = () => clientTheme ?? serverTheme;
   return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};

/** Changes the page right away, and saves the theme for the next visit */
export const changeTheme = async (theme: Theme) => {
   clientTheme = theme;
   listeners.forEach((listener) => listener());

   const body = new FormData();
   body.set("theme", theme);
   try {
      // Not a fetcher: without a connection, it would replace the page with an error and lose unsaved input
      await fetch(href("/api/theme"), { method: "POST", body });
   } catch (error) {
      console.warn("Could not save the theme", error);
   }
};
