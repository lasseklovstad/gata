import type { PushSubscription } from "web-push";

import { formatCountdown, getDateInNorway, getHourInNorway, getSecondsUntilMidnightInNorway } from "~/utils/date.utils";

import { getSubscriptionByUserId } from "../db/pushSubscriptions";
import { claimReminders, type DueReminder } from "../db/reminder";
import { sendPushNotification } from "../services/pushNoticiationService";

// In Norway. If the server is down at the first hour, the reminders are sent later the same day, but not at night.
const FIRST_HOUR = 10;
const LAST_HOUR = 20;

const RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];

const createNotification = (reminder: DueReminder, today: string) => {
   const { eventId, eventTitle } = reminder;
   switch (reminder.type) {
      case "tomorrow": {
         const time = reminder.startTime ? ` kl. ${reminder.startTime}` : "";
         return { body: `⏰ I morgen${time}: ${eventTitle}`, url: `/event/${eventId}` };
      }
      case "answer": {
         const intro = reminder.startDate
            ? `${formatCountdown(reminder.startDate, today)}: ${eventTitle}`
            : `Du har ikke svart på arrangement ${eventTitle}`;
         return { body: `⏰ ${intro}. Si i fra om du kommer 🎉`, url: `/event/${eventId}` };
      }
      case "vote":
         return {
            body: `⏰ Du har ikke stemt i avstemningen ${reminder.pollName} i arrangement ${eventTitle}`,
            url: `/event/${eventId}/polls`,
         };
   }
};

/**
 * Sends the reminders for the day. Does nothing at night, or if they are already sent, so it's safe to call often.
 * @throws if some of them couldn't be sent, after trying to send all of them
 */
export const sendDailyReminders = async (now: Date, retryDelays = RETRY_DELAYS) => {
   const hour = getHourInNorway(now);
   if (hour < FIRST_HOUR || hour > LAST_HOUR) {
      return;
   }
   const today = getDateInNorway(now);
   // "I morgen" is wrong the next day, so don't deliver to devices that are offline until then
   const timeToLiveSeconds = getSecondsUntilMidnightInNorway(now);
   const errors = await Promise.all(
      claimReminders(today).map(async (reminder) => {
         const { body, url } = createNotification(reminder, today);
         const subscriptions = await getSubscriptionByUserId(reminder.userId);
         return await sendPushNotification(
            subscriptions.map((s) => s.subscription as PushSubscription),
            { body, data: { url }, icon: "/logo192.png" },
            { timeToLiveSeconds, retryDelays }
         );
      })
   );
   if (errors.flat().length > 0) {
      throw new AggregateError(errors.flat(), `${errors.flat().length} reminders could not be sent`);
   }
};
