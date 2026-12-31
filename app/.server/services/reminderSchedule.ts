import { captureException } from "@sentry/react-router";

import { sendDailyReminders } from "../data-layer/reminder";

const CHECK_INTERVAL = 10 * 60 * 1000;

const checkReminders = async () => {
   try {
      await sendDailyReminders(new Date());
   } catch (error) {
      console.error(error);
      captureException(error);
   }
};

/** Checks often instead of waiting for the exact time, so the reminders are sent even if the server was down then */
export const startReminderSchedule = () => {
   void checkReminders();
   setInterval(() => void checkReminders(), CHECK_INTERVAL);
};
