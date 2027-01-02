import { addDays, formatISO, parseISO, subDays, subMonths } from "date-fns";
import {
   and,
   asc,
   count,
   eq,
   exists,
   gt,
   gte,
   inArray,
   isNotNull,
   isNull,
   lt,
   lte,
   ne,
   notExists,
   or,
   sql,
   type AnyColumn,
} from "drizzle-orm";

import { db } from "db/config.server";
import {
   eventParticipants,
   eventPolls,
   gataEvent,
   poll,
   pollVote,
   pushSubscriptions,
   reminder,
   reminderRun,
   user,
   userRoles,
} from "db/schema";

import { isMemoryOn, isVisibleTo } from "./eventOverview";

const ANSWER_DAYS_AFTER_DATE_ANNOUNCED = [7, 14];
const ANSWER_DAYS_BEFORE_EVENT = [14, 2];
// At most two a year
const MONTHS_BETWEEN_MEMORIES = 6;
/** For the same event. Only matters if the date is changed. */
const MAX_ANSWER_REMINDERS = 4;
/** Counted from when members could first vote, or could vote again */
const VOTE_DAYS_AFTER_POLL_OPENED = 2;
const VOTE_DAYS_BETWEEN_REMINDERS = 5;
/** For the same poll */
const MAX_VOTE_REMINDERS = 2;

const toDateString = (date: Date) => formatISO(date, { representation: "date" });
const daysAfter = (date: string, days: number) => toDateString(addDays(parseISO(date), days));
const daysBefore = (date: string, days: number) => toDateString(subDays(parseISO(date), days));

/** Someone with a role and push notifications, who can see the event and hasn't turned off its notifications */
const canBeReminded = () =>
   and(
      isVisibleTo(user.id),
      exists(db.select({ id: userRoles.usersId }).from(userRoles).where(eq(userRoles.usersId, user.id))),
      exists(
         db
            .select({ id: pushSubscriptions.userId })
            .from(pushSubscriptions)
            .where(eq(pushSubscriptions.userId, user.id))
      ),
      or(isNull(eventParticipants.unsubscribed), eq(eventParticipants.unsubscribed, false))
   );

const isParticipantInEvent = and(eq(eventParticipants.eventId, gataEvent.id), eq(eventParticipants.userId, user.id));

const inNorway = (timestamp: AnyColumn) => sql<string | null>`date_in_norway(${timestamp})`;

const isNotRemindedToday = (type: "answer" | "tomorrow", today: string) =>
   notExists(
      db
         .select({ id: reminder.id })
         .from(reminder)
         .where(
            and(
               eq(reminder.type, type),
               eq(reminder.eventId, gataEvent.id),
               eq(reminder.userId, user.id),
               eq(reminder.sentDate, today)
            )
         )
   );

const eventColumns = {
   userId: user.id,
   eventId: gataEvent.id,
   eventTitle: gataEvent.title,
};

const findAnswerReminders = (today: string) => {
   const numberOfReminders = db
      .select({ count: count() })
      .from(reminder)
      .where(and(eq(reminder.type, "answer"), eq(reminder.eventId, gataEvent.id), eq(reminder.userId, user.id)));

   return db
      .select({ ...eventColumns, startDate: sql<string>`${gataEvent.startDate}` })
      .from(gataEvent)
      .innerJoin(user, sql`true`)
      .leftJoin(eventParticipants, isParticipantInEvent)
      .where(
         and(
            canBeReminded(),
            or(
               and(
                  inArray(
                     inNorway(gataEvent.dateAnnouncedAt),
                     ANSWER_DAYS_AFTER_DATE_ANNOUNCED.map((days) => daysBefore(today, days))
                  ),
                  gte(gataEvent.startDate, today)
               ),
               and(
                  inArray(
                     gataEvent.startDate,
                     ANSWER_DAYS_BEFORE_EVENT.map((days) => daysAfter(today, days))
                  ),
                  // They have just been told about the event
                  or(isNull(gataEvent.dateAnnouncedAt), ne(inNorway(gataEvent.dateAnnouncedAt), today))
               )
            ),
            isNull(eventParticipants.isParticipating),
            isNotRemindedToday("answer", today),
            lt(sql`${numberOfReminders}`, MAX_ANSWER_REMINDERS)
         )
      )
      .all()
      .map((row) => ({ type: "answer" as const, ...row }));
};

const findTomorrowReminders = (today: string) =>
   db
      .select({ ...eventColumns, startTime: gataEvent.startTime })
      .from(gataEvent)
      .innerJoin(user, sql`true`)
      .innerJoin(eventParticipants, isParticipantInEvent)
      .where(
         and(
            canBeReminded(),
            eq(gataEvent.startDate, daysAfter(today, 1)),
            eq(eventParticipants.isParticipating, true),
            isNotRemindedToday("tomorrow", today)
         )
      )
      .all()
      .map((row) => ({ type: "tomorrow" as const, ...row }));

const findVoteReminders = (today: string) => {
   const lastDayOpened = daysBefore(today, VOTE_DAYS_AFTER_POLL_OPENED);
   const voteReminders = db
      .select({ count: count() })
      .from(reminder)
      .where(and(eq(reminder.type, "vote"), eq(reminder.pollId, poll.id), eq(reminder.userId, user.id)));

   return db
      .select({
         userId: user.id,
         eventId: gataEvent.id,
         eventTitle: gataEvent.title,
         pollId: poll.id,
         pollName: poll.name,
      })
      .from(eventPolls)
      .innerJoin(poll, eq(poll.id, eventPolls.pollId))
      .innerJoin(gataEvent, eq(gataEvent.id, eventPolls.eventId))
      .innerJoin(user, sql`true`)
      .leftJoin(eventParticipants, isParticipantInEvent)
      .where(
         and(
            canBeReminded(),
            eq(poll.isActive, true),
            // Those who can't attend are left out, but not those who haven't answered
            or(isNull(eventParticipants.isParticipating), eq(eventParticipants.isParticipating, true)),
            or(
               and(
                  lte(inNorway(poll.createdAt), lastDayOpened),
                  or(isNull(gataEvent.startDate), gte(gataEvent.startDate, today))
               ),
               // Polls from before createdAt was added can be years old, so they need an event that is still to come
               and(isNull(poll.createdAt), isNotNull(gataEvent.startDate), gte(gataEvent.startDate, today))
            ),
            // Members couldn't vote before the event was published, or while the poll was finished
            or(isNull(gataEvent.publishedAt), lte(inNorway(gataEvent.publishedAt), lastDayOpened)),
            or(isNull(poll.reopenedAt), lte(inNorway(poll.reopenedAt), lastDayOpened)),
            notExists(
               db
                  .select({ userId: pollVote.userId })
                  .from(pollVote)
                  .where(and(eq(pollVote.pollId, poll.id), eq(pollVote.userId, user.id)))
            ),
            lt(sql`${voteReminders}`, MAX_VOTE_REMINDERS),
            notExists(
               db
                  .select({ id: reminder.id })
                  .from(reminder)
                  .where(
                     and(
                        eq(reminder.type, "vote"),
                        eq(reminder.pollId, poll.id),
                        eq(reminder.userId, user.id),
                        sql`${reminder.sentDate} > ${daysBefore(today, VOTE_DAYS_BETWEEN_REMINDERS)}`
                     )
                  )
            )
         )
      )
      .all()
      .map((row) => ({ type: "vote" as const, ...row }));
};

/** About events the member attended, at least six months apart. If there are several memories today, it's about the most recent one. */
const findMemoryReminders = (today: string) => {
   const memories = db
      .select({ ...eventColumns, startDate: sql<string>`${gataEvent.startDate}` })
      .from(gataEvent)
      .innerJoin(user, sql`true`)
      .innerJoin(eventParticipants, isParticipantInEvent)
      .where(
         and(
            canBeReminded(),
            eq(user.memoryNotifications, true),
            isMemoryOn(today),
            eq(eventParticipants.isParticipating, true),
            notExists(
               db
                  .select({ id: reminder.id })
                  .from(reminder)
                  .where(
                     and(
                        eq(reminder.type, "memory"),
                        eq(reminder.userId, user.id),
                        gt(reminder.sentDate, toDateString(subMonths(parseISO(today), MONTHS_BETWEEN_MEMORIES)))
                     )
                  )
            )
         )
      )
      .orderBy(asc(gataEvent.startDate), asc(gataEvent.id))
      .all()
      .map((row) => ({ type: "memory" as const, ...row }));
   // The last one for each member wins
   return [...new Map(memories.map((memory) => [memory.userId, memory])).values()];
};

export type DueReminder = ReturnType<typeof claimReminders>[number];

/**
 * Finds the reminders to send now and saves them as sent, all or nothing. They are saved before they are sent, so if
 * the server stops in between, a reminder is lost instead of sent twice.
 *
 * Answer, vote and memory reminders are only looked for once a day. Reminders about tomorrow are looked for every time, since
 * events can be moved and members can sign up during the day.
 * @param today yyyy-MM-dd
 */
export const claimReminders = (today: string) =>
   db.transaction((tx) => {
      const { changes } = tx.insert(reminderRun).values({ date: today }).onConflictDoNothing().run();
      const isFirstRun = changes > 0;
      // SQLite has a single connection here, so these are part of the transaction
      const reminders = [
         ...findTomorrowReminders(today),
         ...(isFirstRun
            ? [...findAnswerReminders(today), ...findVoteReminders(today), ...findMemoryReminders(today)]
            : []),
      ];
      return reminders.map((dueReminder) => {
         const { userId, type, eventId } = dueReminder;
         const pollId = "pollId" in dueReminder ? dueReminder.pollId : null;
         const { id } = tx
            .insert(reminder)
            .values({ userId, type, eventId, pollId, sentDate: today })
            .returning({ id: reminder.id })
            .get();
         return { ...dueReminder, id };
      });
   });

/** Makes reminders that didn't reach anyone available again, so they are sent later the same day if still relevant */
export const releaseReminders = (reminders: DueReminder[], today: string) =>
   db.transaction((tx) => {
      reminders.forEach(({ id }) => tx.delete(reminder).where(eq(reminder.id, id)).run());
      if (reminders.some(({ type }) => type !== "tomorrow")) {
         tx.delete(reminderRun).where(eq(reminderRun.date, today)).run();
      }
   });
