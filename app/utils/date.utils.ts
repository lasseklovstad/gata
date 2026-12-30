import { differenceInCalendarDays, formatDate, parseISO } from "date-fns";
import { nb } from "date-fns/locale";
import type { Labels } from "react-day-picker";

export const getDateWithTimeZone = (dateString: string) => {
   return new Date(dateString + "Z");
};

export const formatDateTime = (dateString: string) => {
   return formatDate(getDateWithTimeZone(dateString), "dd.MM.yyyy HH:mm");
};

const norwegianDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" });

/** @returns the date in Norway as yyyy-MM-dd. The server runs in UTC, where the day starts later. */
export const getDateInNorway = (date: Date) => norwegianDate.format(date);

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
