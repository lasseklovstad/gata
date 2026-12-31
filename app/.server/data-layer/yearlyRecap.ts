import { href } from "react-router";
import type { PushSubscription } from "web-push";

import { getDateInNorway, getHourInNorway } from "~/utils/date.utils";
import { isAdmin } from "~/utils/roleUtils";

import { getMemberSubscriptions } from "../db/pushSubscriptions";
import type { User } from "../db/user";
import { getFirstEventYear, getIsRecapPublished, insertPublishedRecap } from "../db/yearlyRecap";
import { sendPushNotification } from "../services/pushNoticiationService";

/** Before this there is too little to look back on, and some have their Christmas gathering in November */
const FIRST_PUBLISH_DAY = "11-01";

// In Norway on New Year's Day. If the server is down at the first hour, it is published later the same day.
const FIRST_HOUR = 9;
const LAST_HOUR = 20;

const RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];

/**
 * Earlier years are open to all members. The current year opens when an admin publishes it, and admins can look at it
 * some time before that.
 * @param today yyyy-MM-dd
 * @returns the years the user can see, newest first
 */
export const getRecapYears = async (loggedInUser: User, today: string) => {
   const currentYear = Number(today.slice(0, 4));
   const isCurrentYearOpen =
      (await getIsRecapPublished(currentYear)) ||
      (isAdmin(loggedInUser) && today >= `${currentYear}-${FIRST_PUBLISH_DAY}`);
   const newest = isCurrentYearOpen ? currentYear : currentYear - 1;
   const oldest = Math.min((await getFirstEventYear(today)) ?? newest, newest);
   return Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
};

/** Last year can also be published, in case no one did it before New Year. Older years are not news. */
export const getCanPublishRecap = async (loggedInUser: User, year: number, today: string) => {
   return (
      isAdmin(loggedInUser) &&
      year >= Number(today.slice(0, 4)) - 1 &&
      (await getRecapYears(loggedInUser, today)).includes(year) &&
      !(await getIsRecapPublished(year))
   );
};

const publishAndNotify = async (year: number, notIncludedUser?: string, retryDelays?: number[]) => {
   // It can be published from several places at the same time, but members should only be notified once
   if (!(await insertPublishedRecap(year))) return [];
   const subscriptions = await getMemberSubscriptions(notIncludedUser);
   const { errors } = await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         body: `🎉 Gata ${year} er klar! Se hva vi har gjort i året som gikk`,
         data: { url: href("/recap/:year", { year: year.toString() }) },
         icon: "/logo192.png",
      },
      { retryDelays }
   );
   return errors;
};

export const publishRecapAndNotify = async (loggedInUser: User, year: number) => {
   await publishAndNotify(year, loggedInUser.id);
};

/**
 * Publishes the recap of last year on New Year's Day, unless an admin already has. Safe to call often.
 * @throws if some of the members couldn't be notified, after trying to notify all of them
 */
export const publishLastYearsRecap = async (now: Date, retryDelays = RETRY_DELAYS) => {
   const today = getDateInNorway(now);
   const hour = getHourInNorway(now);
   if (!today.endsWith("-01-01") || hour < FIRST_HOUR || hour > LAST_HOUR) {
      return;
   }
   const errors = await publishAndNotify(Number(today.slice(0, 4)) - 1, undefined, retryDelays);
   if (errors.length > 0) {
      throw new AggregateError(errors, `${errors.length} notifications about the recap could not be sent`);
   }
};
