import { addDays, formatDate, parseISO } from "date-fns";

import { norwegianTimeToDate } from "./date.utils";

type CalendarEvent = {
   id: number;
   title: string;
   description: string;
   /** yyyy-MM-dd */
   startDate: string;
   /** HH:mm in Norway. The entry lasts all day without it. */
   startTime: string | null;
   /** yyyy-MM-dd, the last day */
   endDate: string | null;
};

// Events don't have an end time, only sometimes an end date, and some calendars handle entries without one badly
const DURATION = 2 * 60 * 60 * 1000;

const escapeText = (text: string) =>
   text
      .replace(/\r\n?/g, "\n")
      // Control characters are not allowed in the file
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .replace(/[\\;,]/g, "\\$&")
      .replaceAll("\n", "\\n");

/** Lines can't be longer than 75 bytes. They continue on the next line, after a space. */
const foldLine = (line: string) => {
   let folded = "";
   let length = 0;
   for (const character of line) {
      const size = Buffer.byteLength(character);
      if (length + size > 75) {
         folded += "\r\n ";
         length = 1;
      }
      folded += character;
      length += size;
   }
   return folded;
};

/** UTC, which every calendar shows in the right local time without a time zone definition in the file */
const formatUtc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

const getPeriod = ({ startDate, startTime, endDate }: CalendarEvent) => {
   const dayAfter = addDays(parseISO(endDate ?? startDate), 1);
   if (!startTime) {
      return [
         `DTSTART;VALUE=DATE:${startDate.replaceAll("-", "")}`,
         `DTEND;VALUE=DATE:${formatDate(dayAfter, "yyyyMMdd")}`,
      ];
   }
   const start = norwegianTimeToDate(startDate, startTime);
   const end =
      endDate && endDate !== startDate
         ? norwegianTimeToDate(formatDate(dayAfter, "yyyy-MM-dd"), "00:00")
         : new Date(start.valueOf() + DURATION);
   return [`DTSTART:${formatUtc(start)}`, `DTEND:${formatUtc(end)}`];
};

/** @returns an iCalendar file (RFC 5545) with the event */
export const createCalendarFile = (event: CalendarEvent, url: string, now: Date) => {
   // Google Calendar doesn't show the URL field, so the link is in the description too
   const description = [event.description.trim(), url].filter(Boolean).join("\n\n");
   const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Gata//Gata//NO",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      // The same every time, so calendars can recognize an event that is added again
      `UID:event-${event.id}@gataersamla.no`,
      `DTSTAMP:${formatUtc(now)}`,
      ...getPeriod(event),
      `SUMMARY:${escapeText(event.title)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${url}`,
      "END:VEVENT",
      "END:VCALENDAR",
   ];
   return lines.map((line) => `${foldLine(line)}\r\n`).join("");
};
