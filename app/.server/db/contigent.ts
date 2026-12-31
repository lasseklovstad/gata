import { and, eq } from "drizzle-orm";

import { db } from "db/config.server";
import { contingent, contingentReminderRun } from "db/schema";

export const getContingentInfo = () => {
   return {
      size: process.env.DEFAULT_CONTINGENT_SIZE,
      bank: process.env.CONTINGENT_BANK,
   };
};

export const updateContingent = async (userId: string, year: number, isPaid: boolean, amount: number) => {
   await db
      .insert(contingent)
      .values({ isPaid, year, userId, amount })
      .onConflictDoUpdate({ target: [contingent.userId, contingent.year], set: { isPaid, year, amount } });
};

type ReminderChannel = typeof contingentReminderRun.$inferSelect.channel;

/** @returns false if the reminders are already sent */
export const claimContingentReminders = async (date: string, channel: ReminderChannel) => {
   const claimed = await db.insert(contingentReminderRun).values({ date, channel }).onConflictDoNothing().returning();
   return claimed.length > 0;
};

/** Makes the reminders available again, so they are sent later the same day */
export const releaseContingentReminders = async (date: string, channel: ReminderChannel) => {
   await db
      .delete(contingentReminderRun)
      .where(and(eq(contingentReminderRun.date, date), eq(contingentReminderRun.channel, channel)));
};
