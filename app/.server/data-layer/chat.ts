import type { PushSubscription } from "web-push";

import { getQuote } from "~/routes/chat._index/quote";

import { likeMapping } from "./gataEvent";
import { getTaggedNames } from "./tags";
import { getSubscriptionsForChat } from "../db/pushSubscriptions";
import { getUserNames, type User } from "../db/user";
import { sendPushNotification } from "../services/pushNoticiationService";

type Subscription = Awaited<ReturnType<typeof getSubscriptionsForChat>>[number];

const send = async (subscriptions: Subscription[], body: string, messageId: number) => {
   await sendPushNotification(
      subscriptions.map((s) => s.subscription as PushSubscription),
      { body, data: { url: `/chat?messageId=${messageId}` }, icon: "/logo192.png", title: "Prat" }
   );
};

// Push services refuse messages over 4 kB
const MAX_PREVIEW_LENGTH = 200;

const getPreview = (message: string, numberOfImages: number) => {
   const quote = getQuote(message, numberOfImages);
   return quote.length > MAX_PREVIEW_LENGTH ? `${quote.slice(0, MAX_PREVIEW_LENGTH)}…` : quote;
};

type NewMessage = { id: number; message: string; numberOfImages: number; replyToUserId?: string };

/** Those who have turned off notifications still get them when they are tagged */
export const notifyNewChatMessage = async (
   { id: userId, name }: User,
   { id, message, numberOfImages, replyToUserId }: NewMessage
) => {
   const subscriptions = await getSubscriptionsForChat(userId);
   const preview = getPreview(message, numberOfImages);
   const taggedNames = getTaggedNames(message, await getUserNames());
   const isTagged = (s: Subscription) => taggedNames.has(s.name);
   const isAnswered = (s: Subscription) => s.userId === replyToUserId;
   const subscribed = subscriptions.filter((s) => !isTagged(s) && !s.chatUnsubscribed);
   await Promise.all([
      send(subscriptions.filter(isTagged), `${name} tagget deg: ${preview}`, id),
      send(subscribed.filter(isAnswered), `${name} svarte deg: ${preview}`, id),
      send(
         subscribed.filter((s) => !isAnswered(s)),
         `${name}: ${preview}`,
         id
      ),
   ]);
};

export const notifyChatLike = async (
   loggedInUser: User,
   authorId: string,
   messageId: number,
   type: keyof typeof likeMapping
) => {
   const subscriptions = await getSubscriptionsForChat(loggedInUser.id);
   await send(
      subscriptions.filter((s) => s.userId === authorId && !s.chatUnsubscribed),
      `${loggedInUser.name} reagerte ${likeMapping[type]} på meldingen din`,
      messageId
   );
};
