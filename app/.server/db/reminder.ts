import { addDays, formatISO, parseISO, subDays } from "date-fns";
import { and, count, eq, exists, gte, inArray, isNotNull, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";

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

import { isVisibleTo } from "./eventOverview";

const ANSWER_DAYS_AFTER_EVENT_CREATED = [7, 14];
const ANSWER_DAYS_BEFORE_EVENT = [14, 2];
/** For the same event. Only matters if the date is changed. */
const MAX_ANSWER_REMINDERS = 4;
const VOTE_DAYS_AFTER_POLL_CREATED = 2;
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

const eventColumns = {
   userId: user.id,
   eventId: gataEvent.id,
   eventTitle: gataEvent.title,
   startDate: gataEvent.startDate,
};

const findAnswerReminders = (today: string) => {
   const numberOfReminders = db
      .select({ count: count() })
      .from(reminder)
      .where(and(eq(reminder.type, "answer"), eq(reminder.eventId, gataEvent.id), eq(reminder.userId, user.id)));

   return db
      .select(eventColumns)
      .from(gataEvent)
      .innerJoin(user, sql`true`)
      .leftJoin(eventParticipants, isParticipantInEvent)
      .where(
         and(
            canBeReminded(),
            or(
               and(
                  inArray(
                     sql`date_in_norway(${gataEvent.createdAt})`,
                     ANSWER_DAYS_AFTER_EVENT_CREATED.map((days) => daysBefore(today, days))
                  ),
                  or(isNull(gataEvent.startDate), gte(gataEvent.startDate, today))
               ),
               inArray(
                  gataEvent.startDate,
                  ANSWER_DAYS_BEFORE_EVENT.map((days) => daysAfter(today, days))
               )
            ),
            isNull(eventParticipants.isParticipating),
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
         and(canBeReminded(), eq(gataEvent.startDate, daysAfter(today, 1)), eq(eventParticipants.isParticipating, true))
      )
      .all()
      .map((row) => ({ type: "tomorrow" as const, ...row }));

const findVoteReminders = (today: string) => {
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
                  lte(sql`date_in_norway(${poll.createdAt})`, daysBefore(today, VOTE_DAYS_AFTER_POLL_CREATED)),
                  or(isNull(gataEvent.startDate), gte(gataEvent.startDate, today))
               ),
               // Polls from before createdAt was added can be years old, so they need an event that is still to come
               and(isNull(poll.createdAt), isNotNull(gataEvent.startDate), gte(gataEvent.startDate, today))
            ),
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

export type DueReminder = ReturnType<typeof claimReminders>[number];

/**
 * Finds the reminders for a day and saves them as sent, all or nothing. They are saved before they are sent, so if the
 * server stops in between, a reminder is lost instead of sent twice.
 * @param today yyyy-MM-dd
 * @returns nothing if the reminders for the day are already claimed
 */
export const claimReminders = (today: string) =>
   db.transaction((tx) => {
      const { changes } = tx.insert(reminderRun).values({ date: today }).onConflictDoNothing().run();
      if (changes === 0) {
         return [];
      }
      // SQLite has a single connection here, so these are part of the transaction
      const reminders = [...findTomorrowReminders(today), ...findAnswerReminders(today), ...findVoteReminders(today)];
      reminders.forEach(({ userId, type, eventId, ...rest }) => {
         const pollId = "pollId" in rest ? rest.pollId : null;
         tx.insert(reminder).values({ userId, type, eventId, pollId, sentDate: today }).run();
      });
      return reminders;
   });
