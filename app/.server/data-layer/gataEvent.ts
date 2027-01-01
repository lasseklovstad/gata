import type { PushSubscription } from "web-push";
import { z } from "zod";

import { formatDateRange } from "~/utils/date.utils";
import { escapeHtml } from "~/utils/emailUtils";
import type { EventSchema } from "~/utils/schemas/eventSchema";

import { getEvent, getEventParticipant, insertEvent, updateEvent, updateIsUserParticipating } from "../db/gataEvent";
import {
   getAllSubscriptions,
   getAllSubscriptionsNotUnsubscribedEvent,
   getAllSubscriptionsInvolvedInMessage,
   getSubscriptionForMessage,
   getAllSubscriptionsForEvent,
} from "../db/pushSubscriptions";
import { getSubscribedUsersWithoutPush, type User } from "../db/user";
import { sendEmails } from "../services/email";
import { sendPushNotification } from "../services/pushNoticiationService";

export const updateParticipatingAndNotify = async (
   loggedInUser: User,
   eventId: number,
   status: "going" | "notGoing",
   reason: string | undefined
) => {
   const oldEventParticipant = await getEventParticipant(eventId, loggedInUser.id);
   const isParticipating = status === "going";
   const notAttendingReason = status === "notGoing" && reason ? reason : null;
   await updateIsUserParticipating(eventId, loggedInUser.id, isParticipating, notAttendingReason);

   if (oldEventParticipant?.isParticipating !== isParticipating) {
      const event = await getEvent(eventId);
      const subscriptions = await getAllSubscriptionsNotUnsubscribedEvent(eventId, loggedInUser.id);

      await sendPushNotification(
         subscriptions.map((s) => s.subscription as PushSubscription),
         {
            body: `${status === "going" ? "✔️" : "❌"} ${loggedInUser.name} ${status === "going" ? "skal delta på" : "kan ikke delta på"} arrangement ${event.title}`,
            data: { url: `/event/${eventId}` },
            icon: "/logo192.png",
         }
      );
   }
};

export const updateEventAndNotify = async (
   loggedInUser: User,
   eventId: number,
   { startDate, startTime, endDate, description, title, visibility }: EventSchema,
   shouldNotifyNewEvent: boolean,
   origin: string
) => {
   await updateEvent(eventId, {
      title,
      description,
      startTime: startTime ?? null,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      visibility,
   });

   const event = await getEvent(eventId);

   if (shouldNotifyNewEvent) {
      await notifyNewEvent(loggedInUser, event, origin);
   } else {
      const subscriptions = await getAllSubscriptionsNotUnsubscribedEvent(eventId, loggedInUser.id);
      await sendPushNotification(
         subscriptions.map((s) => s.subscription as PushSubscription),
         {
            body: `📅 Arrangement ${event.title} er oppdatert`,
            data: { url: `/event/${eventId}` },
            icon: "/logo192.png",
         }
      );
   }
};

type NewEvent = {
   id: number;
   title: string;
   startDate?: string | null;
   startTime?: string | null;
   endDate?: string | null;
};

const notifyNewEvent = async (loggedInUser: User, event: NewEvent, origin: string) => {
   const subscriptions = await getAllSubscriptions(loggedInUser.id);
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         body: `📅 Nytt arrangement ${event.title} opprettet. Si i fra om du kommer 🎉`,
         data: { url: `/event/${event.id}` },
         icon: "/logo192.png",
      }
   );
   // After the push, which removes expired subscriptions, so those members get the email instead
   await emailNewEvent(loggedInUser, event, origin);
};

const emailNewEvent = async (
   loggedInUser: User,
   { id, title, startDate, startTime, endDate }: NewEvent,
   origin: string
) => {
   // One invalid address could make Resend refuse the emails to everyone
   const users = (await getSubscribedUsersWithoutPush(loggedInUser.id)).filter(
      ({ email }) => z.string().email().safeParse(email).success
   );
   const subject = `Nytt arrangement: ${title}`;
   const html = `
      <h1>${escapeHtml(title)}</h1>
      <p>Dato: ${startDate ? formatDateRange(startDate, endDate) : "Ikke bestemt enda"}</p>
      <p>Tidspunkt: ${startTime ? escapeHtml(startTime) : "Ikke bestemt enda"}</p>
      <p><a href="${origin}/event/${id}">Se arrangementet og si i fra om du kommer</a></p>
      <p>Du får denne e-posten fordi du har skrudd på e-post i profilen din på Gata, og ikke har push notifikasjoner.</p>
      `;
   await sendEmails(users.map((user) => ({ to: user.email, subject, html })));
};

export const createEventAndNotify = async (
   loggedInUser: User,
   { startDate, startTime, endDate, description, title, visibility }: EventSchema,
   origin: string
) => {
   const eventId = await insertEvent({
      title,
      description,
      startTime: startTime ?? null,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      createdBy: loggedInUser.id,
      visibility,
   });

   if (visibility === "everyone") {
      await notifyNewEvent(loggedInUser, { id: eventId, title, startDate, startTime, endDate }, origin);
   }

   return eventId;
};

export const notifyParticipantsImagesIsUploaded = async (loggedInUser: User, eventId: number) => {
   const subscriptions = await getAllSubscriptionsNotUnsubscribedEvent(eventId, loggedInUser.id);
   const event = await getEvent(eventId);
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         body: `Arrangement ${event.title} er oppdatert med nye bilder 📷`,
         data: { url: `/event/${eventId}` },
         icon: "/logo192.png",
      }
   );
};

export const notifyParticipantsNewPostCreated = async (
   userThatCreatedPost: User,
   eventId: number,
   messageId: number,
   message: string
) => {
   const subscriptions = await getAllSubscriptionsForEvent(eventId, userThatCreatedPost.id);
   const event = await getEvent(eventId);
   await Promise.all(
      subscriptions.map((s) => {
         const subscribed = s.unsubscribed === false || s.unsubscribed === null;
         const isTagged = message.includes(`@${s.name}`);
         if (subscribed || isTagged) {
            // Send push if user is tagged or subscribed
            return sendPushNotification([s.subscription as PushSubscription], {
               body: isTagged
                  ? `${userThatCreatedPost.name} tagget deg i et nytt innlegg`
                  : `${userThatCreatedPost.name} publiserte et nytt innlegg`,
               data: { url: `/event/${eventId}?messageId=${messageId}` },
               icon: "/logo192.png",
               title: event.title,
            });
         }
         return Promise.resolve();
      })
   );
};

export const notifyParticipantsReplyToPost = async (
   loggedInUser: User,
   eventId: number,
   messageId: number,
   replyId: number,
   message: string
) => {
   const subscriptionsInvolvedInMessage = await getAllSubscriptionsInvolvedInMessage(messageId, loggedInUser.id);
   const subscriptions = await getAllSubscriptionsForEvent(eventId, loggedInUser.id);
   const event = await getEvent(eventId);
   await Promise.all(
      subscriptions.map((s) => {
         const subscribedToMessage = subscriptionsInvolvedInMessage.find(
            (subscription) => subscription.userId === s.userId
         );
         const isTagged = message.includes(`@${s.name}`);
         if (subscribedToMessage || isTagged) {
            // Send push if user is tagged or subscribed
            return sendPushNotification([s.subscription as PushSubscription], {
               body: isTagged
                  ? `${loggedInUser.name} tagget deg i en kommentar`
                  : `${loggedInUser.name} kommenterte på et innlegg`,
               data: { url: `/event/${eventId}?messageId=${replyId}` },
               icon: "/logo192.png",
               title: event.title,
            });
         }
         return Promise.resolve();
      })
   );
};

export const likeMapping = {
   thumbsUp: "👍",
   thumbsDown: "👎",
   heart: "❤️",
   party: "🎉",
   cry: "😢",
   angry: "😠",
   haha: "😂",
};

export const notifyParticipantLikeOnPost = async (
   loggedInUser: User,
   eventId: number,
   messageId: number,
   type: keyof typeof likeMapping
) => {
   const subscriptions = await getSubscriptionForMessage(messageId, loggedInUser.id);
   const event = await getEvent(eventId);
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      {
         body: `${loggedInUser.name} reagerte ${likeMapping[type]} på ditt innlegg`,
         data: { url: `/event/${eventId}?messageId=${messageId}` },
         icon: "/logo192.png",
         title: event.title,
      }
   );
};
