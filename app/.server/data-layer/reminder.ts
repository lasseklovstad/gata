import type { PushSubscription } from "web-push";

import {
   formatCountdown,
   formatYearsAgo,
   getDateInNorway,
   getHourInNorway,
   getSecondsUntilMidnightInNorway,
} from "~/utils/date.utils";

import { getSubscriptionByUserId } from "../db/pushSubscriptions";
import { claimReminders, releaseReminders, type DueReminder } from "../db/reminder";
import { sendPushNotification } from "../services/pushNoticiationService";

// In Norway. If the server is down at the first hour, the reminders are sent later the same day, but not at night.
const FIRST_HOUR = 10;
const LAST_HOUR = 20;

const RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];

const createNotification = (reminder: DueReminder, today: string): { title?: string; body: string; url: string } => {
   const { eventId, eventTitle } = reminder;
   switch (reminder.type) {
      case "tomorrow": {
         const time = reminder.startTime ? ` kl. ${reminder.startTime}` : "";
         return { body: `⏰ I morgen${time}: ${eventTitle}`, url: `/event/${eventId}` };
      }
      case "answer":
         return {
            body: `⏰ ${formatCountdown(reminder.startDate, today)}: ${eventTitle}. Si i fra om du kommer 🎉`,
            url: `/event/${eventId}`,
         };
      case "vote":
         return {
            body: `⏰ Du har ikke stemt i avstemningen ${reminder.pollName} i arrangement ${eventTitle}`,
            url: `/event/${eventId}/polls`,
         };
      case "memory":
         return {
            title: "På denne dagen",
            body: `${formatYearsAgo(reminder.startDate, today)} ${eventTitle} 📷`,
            url: `/event/${eventId}/images`,
         };
   }
};

/**
 * Sends the reminders for the day that aren't already sent. Does nothing at night. Safe to call often.
 * Reminders that didn't reach any of the member's devices are sent the next time it's called the same day.
 * @throws if some of them couldn't be sent, after trying to send all of them
 */
export const sendDailyReminders = async (now: Date, retryDelays = RETRY_DELAYS) => {
   const hour = getHourInNorway(now);
   if (hour < FIRST_HOUR || hour > LAST_HOUR) {
      return;
   }
   const today = getDateInNorway(now);
   // "I morgen" and "3 år siden" are wrong the next day, so don't deliver to devices that are offline until then
   const timeToLiveSeconds = getSecondsUntilMidnightInNorway(now);
   const results = await Promise.all(
      claimReminders(today).map(async (reminder) => {
         const { title, body, url } = createNotification(reminder, today);
         const subscriptions = await getSubscriptionByUserId(reminder.userId);
         const result = await sendPushNotification(
            subscriptions.map((s) => s.subscription as PushSubscription),
            { title, body, data: { url }, icon: "/logo192.png" },
            { timeToLiveSeconds, retryDelays }
         );
         return { ...result, reminder };
      })
   );
   releaseReminders(
      results.filter((result) => result.canSendAgain).map((result) => result.reminder),
      today
   );
   const errors = results.flatMap((result) => result.errors);
   if (errors.length > 0) {
      throw new AggregateError(errors, `${errors.length} reminders could not be sent`);
   }
};
