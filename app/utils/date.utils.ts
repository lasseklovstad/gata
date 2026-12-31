import { differenceInCalendarDays, formatDate, parseISO } from "date-fns";
import { nb } from "date-fns/locale";
import type { Labels } from "react-day-picker";

const norwegianDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" });

/** @returns the date in Norway as yyyy-MM-dd. The server runs in UTC, where the day starts later. */
export const getDateInNorway = (date: Date) => norwegianDate.format(date);

const norwegianHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" });

/** @returns the hour in Norway, from 0 to 23 */
export const getHourInNorway = (date: Date) => Number(norwegianHour.format(date));

const norwegianDateTime = new Intl.DateTimeFormat("en-GB", {
   timeZone: "Europe/Oslo",
   day: "2-digit",
   month: "2-digit",
   year: "numeric",
   hour: "2-digit",
   minute: "2-digit",
});

/** @returns the time in Norway as dd.MM.yyyy HH:mm, the same on the server and in the browser */
export const formatDateTime = (date: Date) => norwegianDateTime.format(date).replaceAll("/", ".").replace(",", "");

/** @returns the date in Norway as d.M.yyyy, the same on the server and in the browser */
export const formatShortDate = (date: Date) => formatDate(parseISO(getDateInNorway(date)), "d.M.yyyy");

/** @param date yyyy-MM-dd */
export const formatLongDate = (date: string) => formatDate(parseISO(date), "PPPP", { locale: nb });

/** Both dates are yyyy-MM-dd */
export const formatCountdown = (date: string, today: string) => {
   const days = differenceInCalendarDays(parseISO(date), parseISO(today));
   if (days === 0) return "I dag";
   if (days === 1) return "I morgen";
   return `Om ${days} dager`;
};

export const dayPickerLabels = {
   labelNext: () => "Gå til neste måned",
   labelPrevious: () => "Gå til forrige måned",
   labelMonthDropdown: () => "Velg måned",
   labelYearDropdown: () => "Velg år",
   labelGridcell: (date, modifiers, options) => formatDate(date, "PPPP", options),
   labelDayButton: (date, modifiers, options) => formatDate(date, "PPPP", options),
} satisfies Partial<Labels>;
