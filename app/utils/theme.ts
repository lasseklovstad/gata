import { useFetcher } from "react-router";
import { z } from "zod";

export const themeSchema = z.enum(["system", "light", "dark"]);
export type Theme = z.infer<typeof themeSchema>;

export const THEME_FETCHER_KEY = "theme";

/** @returns the theme that is being saved, so the page changes right away, or else the saved one */
export const useTheme = (savedTheme: Theme = "system"): Theme => {
   const fetcher = useFetcher({ key: THEME_FETCHER_KEY });
   const submitted = themeSchema.safeParse(fetcher.formData?.get("theme"));
   return submitted.success ? submitted.data : savedTheme;
};
