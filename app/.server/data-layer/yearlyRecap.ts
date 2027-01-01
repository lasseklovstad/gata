import { href } from "react-router";
import type { PushSubscription } from "web-push";

import { getDateInNorway, getHourInNorway } from "~/utils/date.utils";
import { isAdmin } from "~/utils/roleUtils";

import { getMemberSubscriptions } from "../db/pushSubscriptions";
import type { User } from "../db/user";
import { deletePublishedRecap, getFirstEventYear, insertPublishedRecap } from "../db/yearlyRecap";
import { sendPushNotification } from "../services/pushNoticiationService";

/** Before this there is too little to look back on, and some have their Christmas gathering in November */
const FIRST_PREVIEW_DAY = "11-01";

// In Norway on New Year's Day. If the server is down at the first hour, it is published later the same day.
const FIRST_HOUR = 9;
const LAST_HOUR = 20;

const RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];

/**
 * Earlier years are open to all members. Admins can look at the current year some time before it is over.
 * @param today yyyy-MM-dd
 * @returns the years the user can see, newest first
 */
export const getRecapYears = async (loggedInUser: User, today: string) => {
   const currentYear = Number(today.slice(0, 4));
   const isCurrentYearOpen = isAdmin(loggedInUser) && today >= `${currentYear}-${FIRST_PREVIEW_DAY}`;
   const newest = isCurrentYearOpen ? currentYear : currentYear - 1;
   const oldest = Math.min((await getFirstEventYear(today)) ?? newest, newest);
   return Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
};

/**
 * Publishes the recap of last year on New Year's Day, and notifies all members. Safe to call often.
 * If no one could be reached, it is tried again the next time it's called the same day.
 * @throws if some of the members couldn't be notified, after trying to notify all of them
 */
export const publishLastYearsRecap = async (now: Date, retryDelays = RETRY_DELAYS) => {
   const today = getDateInNorway(now);
   const hour = getHourInNorway(now);
   if (!today.endsWith("-01-01") || hour < FIRST_HOUR || hour > LAST_HOUR) {
      return;
   }
   const year = Number(today.slice(0, 4)) - 1;
   if (!(await insertPublishedRecap(year))) return;
   const subscriptions = await getMemberSubscriptions();
   const { errors, canSendAgain } = await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         title: `🎉 Gata ${year} er klar!`,
         body: "Se hva vi har gjort i året som gikk",
         data: { url: href("/recap/:year", { year: year.toString() }) },
         icon: "/logo192.png",
      },
      { retryDelays }
   );
   if (canSendAgain) {
      await deletePublishedRecap(year);
   }
   if (errors.length > 0) {
      throw new AggregateError(errors, `${errors.length} notifications about the recap could not be sent`);
   }
};
