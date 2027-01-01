import { differenceInCalendarDays, formatDate, parseISO } from "date-fns";
import { nb } from "date-fns/locale";
import type { Labels } from "react-day-picker";

const norwegianDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" });

/** @returns the date in Norway as yyyy-MM-dd. The server runs in UTC, where the day starts later. */
export const getDateInNorway = (date: Date) => norwegianDate.format(date);

const norwegianHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" });

/** @returns the hour in Norway, from 0 to 23 */
export const getHourInNorway = (date: Date) => Number(norwegianHour.format(date));

const HOUR = 60 * 60 * 1000;

/** @returns seconds until the next day starts in Norway. Can be an hour off before 3 at night when the clocks change. */
export const getSecondsUntilMidnightInNorway = (date: Date) => {
   const startOfHour = Math.floor(date.valueOf() / HOUR) * HOUR;
   const midnight = startOfHour + (24 - getHourInNorway(date)) * HOUR;
   return Math.floor((midnight - date.valueOf()) / 1000);
};

const norwegianTimestamp = new Intl.DateTimeFormat("sv-SE", {
   timeZone: "Europe/Oslo",
   dateStyle: "short",
   timeStyle: "medium",
});

/** @returns how many milliseconds Norway is ahead of UTC */
const getNorwegianOffset = (timestamp: number) =>
   Date.parse(`${norwegianTimestamp.format(timestamp).replace(" ", "T")}Z`) - timestamp;

/**
 * @param date yyyy-MM-dd
 * @param time HH:mm in Norway
 */
export const norwegianTimeToDate = (date: string, time: string) => {
   const timestamp = Date.parse(`${date}T${time}Z`);
   // The first offset can be from the wrong side of a clock change, but is close enough to find the right one
   const estimate = timestamp - getNorwegianOffset(timestamp);
   return new Date(timestamp - getNorwegianOffset(estimate));
};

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

/**
 * Leaves out the end date if it's missing or the same day
 * @param startDate yyyy-MM-dd
 * @param endDate yyyy-MM-dd
 * @param startTime HH:mm
 */
export const formatDateRange = (startDate: string, endDate?: string | null, startTime?: string | null) => {
   const start = formatLongDate(startDate) + (startTime ? ` kl. ${startTime}` : "");
   return endDate && endDate !== startDate ? `${start} – ${formatLongDate(endDate)}` : start;
};

/** Both dates are yyyy-MM-dd. An event that started before today is expected to still be going on. */
export const formatCountdown = (date: string, today: string) => {
   const days = differenceInCalendarDays(parseISO(date), parseISO(today));
   if (days < 0) return "Pågår";
   if (days === 0) return "I dag";
   if (days === 1) return "I morgen";
   return `Om ${days} dager`;
};

/** Both dates are yyyy-MM-dd, on the same day in different years */
export const formatYearsAgo = (date: string, today: string) =>
   `${Number(today.slice(0, 4)) - Number(date.slice(0, 4))} år siden`;

export const dayPickerLabels = {
   labelNext: () => "Gå til neste måned",
   labelPrevious: () => "Gå til forrige måned",
   labelMonthDropdown: () => "Velg måned",
   labelYearDropdown: () => "Velg år",
   labelGridcell: (date, modifiers, options) => formatDate(date, "PPPP", options),
   labelDayButton: (date, modifiers, options) => formatDate(date, "PPPP", options),
} satisfies Partial<Labels>;
