import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import { subDays } from "date-fns";

import { isValidEmail } from "~/utils/emailUtils";
import { getAppOriginForJobs } from "~/utils/env.server";

import { sendEmails } from "./email";
import { getUsersToEmailAboutLostPush, savePushLostEmailed } from "../db/pushSubscriptions";

/** Resend limits requests per second, and login codes and other emails must get through at the same time */
const PAUSE = 1000;

/**
 * Tells users who lost push on their last device how to turn it on again. Safe to call often: each loss is emailed
 * once, and emails that couldn't be sent are tried again the next time it's called within a day.
 */
export const sendPushLostEmails = async (now: Date) => {
   const lost = await getUsersToEmailAboutLostPush(subDays(now, 1));
   // Resend would refuse an invalid address on every retry
   const users = lost.filter(({ email }) => isValidEmail(email));
   const origin = getAppOriginForJobs();
   const html = `
      <h1>Du får ikke lenger push notifikasjoner</h1>
      <p>Vi prøvde å sende deg en push notifikasjon fra Gata, men den kom ikke fram. Du får derfor ingen flere før du skrur dem på igjen.</p>
      <p><a href="${origin}/home">Åpne Gata</a>, så får du spørsmål om å skru dem på. Har du lagt Gata til på Hjem-skjermen, må du åpne appen derfra.</p>
      <p>Får du ikke spørsmålet, kan du skru dem på under «Rediger profil» i menyen.</p>
      `;
   for (const [index, user] of users.entries()) {
      if (index > 0) await sleep(PAUSE);
      // One key per user, so a retry is recognised no matter who else is emailed. Includes the time, so losing push
      // twice in a day isn't taken for the same email
      const hash = createHash("sha256").update(JSON.stringify(user)).digest("hex");
      const email = { to: user.email, subject: "Skru på push notifikasjoner fra Gata igjen", html };
      // Saved after it's sent, so it's tried again if the server stops in between. The key stops it from arriving twice
      if (await sendEmails([email], `push-lost/${hash}`)) await savePushLostEmailed(user.id);
   }
};
