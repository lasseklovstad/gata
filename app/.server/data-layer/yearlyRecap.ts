import { href } from "react-router";
import type { PushSubscription } from "web-push";

import { isAdmin } from "~/utils/roleUtils";

import { getMemberSubscriptions } from "../db/pushSubscriptions";
import type { User } from "../db/user";
import { getFirstEventYear, getIsRecapPublished, insertPublishedRecap } from "../db/yearlyRecap";
import { sendPushNotification } from "../services/pushNoticiationService";

/** Before this there is too little to look back on, and some have their Christmas gathering in November */
const FIRST_PUBLISH_DAY = "11-01";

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

export const publishRecapAndNotify = async (loggedInUser: User, year: number) => {
   // Two admins can publish at the same time, but members should only be notified once
   if (!(await insertPublishedRecap(year))) return;
   const subscriptions = await getMemberSubscriptions(loggedInUser.id);
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         body: `🎉 Gata ${year} er klar! Se hva vi har gjort i året som gikk`,
         data: { url: href("/recap/:year", { year: year.toString() }) },
         icon: "/logo192.png",
      }
   );
};
