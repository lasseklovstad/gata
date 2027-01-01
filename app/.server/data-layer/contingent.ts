import { createHash } from "node:crypto";

import { addDays, formatISO, parseISO } from "date-fns";
import { href } from "react-router";
import type { PushSubscription } from "web-push";

import { getDateInNorway, getHourInNorway, getSecondsUntilMidnightInNorway } from "~/utils/date.utils";
import { getAppOriginForJobs } from "~/utils/env.server";

import { claimContingentReminders, getContingentInfo, releaseContingentReminders } from "../db/contigent";
import { getSubscriptionByUserId } from "../db/pushSubscriptions";
import { getUsersThatHasNotPaidContingent } from "../db/user";
import { sendEmails } from "../services/email";
import { sendPushNotification } from "../services/pushNoticiationService";

/** The yearly meeting is on the same date every year */
const MEETING_DAY = "12-22";
const DAYS_BEFORE_MEETING = [28, 14, 7, 2];

// In Norway. If the server is down at the first hour, the reminders are sent later the same day, but not at night.
const FIRST_HOUR = 10;
const LAST_HOUR = 20;

const RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];

type NotPaidUser = Awaited<ReturnType<typeof getUsersThatHasNotPaidContingent>>[number];

const sendPushReminders = async (users: NotPaidUser[], year: string, now: Date, retryDelays: number[]) => {
   const today = getDateInNorway(now);
   if (!(await claimContingentReminders(today, "push"))) return;
   const { size, bank } = getContingentInfo();
   // Members can pay before a device that is offline gets the message
   const timeToLiveSeconds = getSecondsUntilMidnightInNorway(now);
   const results = await Promise.all(
      users.map(async (user) => {
         const subscriptions = await getSubscriptionByUserId(user.id);
         const result = await sendPushNotification(
            subscriptions.map((s) => s.subscription as PushSubscription),
            {
               body: `💰 Du har ikke betalt kontingenten for ${year}. Betal ${user.amount ?? size}kr til ${bank} før årsmøtet 22. desember`,
               data: { url: href("/member/:memberId", { memberId: user.id }) },
               icon: "/logo192.png",
            },
            { timeToLiveSeconds, retryDelays }
         );
         return { ...result, hasDevice: subscriptions.length > 0 };
      })
   );
   const withDevice = results.filter((result) => result.hasDevice);
   if (withDevice.length > 0 && withDevice.every((result) => result.canSendAgain)) {
      await releaseContingentReminders(today, "push");
   }
   const errors = results.flatMap((result) => result.errors);
   if (errors.length > 0) {
      throw new AggregateError(errors, `${errors.length} contingent reminders could not be sent as push`);
   }
};

const sendEmailReminders = async (users: NotPaidUser[], year: string, today: string) => {
   if (!(await claimContingentReminders(today, "email"))) return;
   const { size, bank } = getContingentInfo();
   const origin = getAppOriginForJobs();
   const emails = users.map((user) => {
      const url = `${origin}${href("/member/:memberId", { memberId: user.id })}`;
      return {
         to: user.email,
         subject: `Du har ikke betalt Gata-kontingenten for ${year}!`,
         html: `
      <h1>Betal kontingent</h1>
      <p>Du har ikke betalt kontingenten på ${user.amount ?? size}kr til ${bank}!</p>
      <p>Betal før årsmøtet 22. desember.</p>
      <p>Se det på <a href="${url}">${url}</a></p>
      `,
      };
   });
   const hash = createHash("sha256").update(JSON.stringify(emails)).digest("hex");
   if (!(await sendEmails(emails, `contingent/${today}/${hash}`))) {
      await releaseContingentReminders(today, "email");
      throw new Error("The contingent reminders could not be sent as email");
   }
};

/**
 * Reminds members who haven't paid this year's contingent, some days before the yearly meeting. Safe to call often.
 * Emails that couldn't be sent, and push notifications that didn't reach anyone, are tried again the next time it's
 * called the same day.
 * @throws if some of the reminders couldn't be sent, after trying to send all of them
 */
export const sendContingentReminders = async (now: Date, retryDelays = RETRY_DELAYS) => {
   const hour = getHourInNorway(now);
   if (hour < FIRST_HOUR || hour > LAST_HOUR) {
      return;
   }
   const today = getDateInNorway(now);
   const year = today.slice(0, 4);
   const isReminderDay = DAYS_BEFORE_MEETING.some(
      (days) => formatISO(addDays(parseISO(today), days), { representation: "date" }) === `${year}-${MEETING_DAY}`
   );
   if (!isReminderDay) {
      return;
   }
   const users = await getUsersThatHasNotPaidContingent(Number(year));
   const results = await Promise.allSettled([
      sendPushReminders(users, year, now, retryDelays),
      sendEmailReminders(users, year, today),
   ]);
   const errors = results.flatMap((result) => (result.status === "rejected" ? [result.reason as unknown] : []));
   if (errors.length > 0) {
      throw new AggregateError(errors, "Some contingent reminders could not be sent");
   }
};
