import { createHash } from "node:crypto";

import { subDays } from "date-fns";
import { z } from "zod";

import { sendEmails } from "./email";
import { claimPushLostEmails, releasePushLostEmails } from "../db/pushSubscriptions";

/**
 * Tells users who lost push on their last device how to turn it on again. Safe to call often: each loss is emailed
 * once, and emails that couldn't be sent are tried again the next time it's called within a day.
 */
export const sendPushLostEmails = async (now: Date) => {
   const claimed = claimPushLostEmails(now, subDays(now, 1));
   // One invalid address could make Resend refuse the emails to everyone
   const users = claimed.filter(({ email }) => z.string().email().safeParse(email).success);
   const origin = process.env.APP_ORIGIN ?? "https://gataersamla.no";
   const html = `
      <h1>Du får ikke lenger push notifikasjoner</h1>
      <p>Vi prøvde å sende deg en push notifikasjon fra Gata, men den kom ikke fram. Du får derfor ingen flere før du skrur dem på igjen.</p>
      <p><a href="${origin}/home">Åpne Gata</a>, så får du spørsmål om å skru dem på. Har du lagt Gata til på Hjem-skjermen, må du åpne appen derfra.</p>
      `;
   const emails = users.map(({ email }) => ({
      to: email,
      subject: "Skru på push notifikasjoner fra Gata igjen",
      html,
   }));
   // Includes the time, so losing push twice in a day isn't taken for the same email
   const hash = createHash("sha256").update(JSON.stringify(users)).digest("hex");
   if (!(await sendEmails(emails, `push-lost/${hash}`))) {
      releasePushLostEmails(users.map(({ id }) => id));
   }
};
