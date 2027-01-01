import { captureException } from "@sentry/react-router";

import { sendPushLostEmails } from "./pushLostEmail";
import { sendContingentReminders } from "../data-layer/contingent";
import { sendDailyReminders } from "../data-layer/reminder";
import { publishLastYearsRecap } from "../data-layer/yearlyRecap";

const CHECK_INTERVAL = 10 * 60 * 1000;

const run = async (job: (now: Date) => Promise<void>) => {
   try {
      await job(new Date());
   } catch (error) {
      console.error(error);
      captureException(error);
   }
};

/**
 * Checks often instead of waiting for the exact time, so everything is sent even if the server was down then.
 * The checks are on the clock (09:00, 09:10 and so on), so it's also sent on time.
 */
export const startReminderSchedule = () => {
   void run(publishLastYearsRecap);
   void run(sendDailyReminders);
   void run(sendContingentReminders);
   void run(sendPushLostEmails);
   setTimeout(startReminderSchedule, CHECK_INTERVAL - (Date.now() % CHECK_INTERVAL));
};
