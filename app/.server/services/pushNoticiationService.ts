import { setTimeout as sleep } from "node:timers/promises";

import webpush, { WebPushError, type PushSubscription } from "web-push";

import { deletePushSubscription } from "../db/pushSubscriptions";

type SendOptions = {
   /** How long the push service keeps trying if the device is offline. The default is four weeks. */
   timeToLiveSeconds?: number;
   /** How long to wait before each new attempt after a temporary error, in milliseconds. The default is not to retry. */
   retryDelays?: number[];
};

/** Only errors where the push service can't have accepted the message, so no one gets it twice */
const canRetry = (error: unknown) => {
   if (error instanceof WebPushError) {
      return [429, 500, 503].includes(error.statusCode);
   }
   // Node throws an AggregateError when it can't connect to any of the addresses of a host
   const syscall = (error as NodeJS.ErrnoException | undefined)?.syscall;
   return error instanceof AggregateError || syscall === "connect" || syscall === "getaddrinfo";
};

const sendWithRetries = async (
   subscription: PushSubscription,
   payload: string,
   { timeToLiveSeconds, retryDelays = [] }: SendOptions
) => {
   const start = Date.now();
   for (let attempt = 0; ; attempt++) {
      const elapsedSeconds = Math.ceil((Date.now() - start) / 1000);
      try {
         return await webpush.sendNotification(subscription, payload, {
            TTL: timeToLiveSeconds === undefined ? undefined : Math.max(0, timeToLiveSeconds - elapsedSeconds),
            timeout: 10_000,
            // With the default, the push service can hold it back to save battery until something else wakes the phone
            urgency: "high",
            headers: { "Content-Type": "application/json" },
            vapidDetails: {
               privateKey: process.env.PWA_PRIVATE_KEY,
               publicKey: process.env.PWA_PUBLIC_KEY,
               subject: "mailto:admin@gataersamla.no",
            },
         });
      } catch (error) {
         if (attempt >= retryDelays.length || !canRetry(error)) {
            throw error;
         }
         await sleep(retryDelays[attempt]);
      }
   }
};

/**
 * @returns the errors from the subscriptions that couldn't be reached, except those that no longer exist, and whether
 * the same notification can be sent again later without anyone getting it twice
 */
export const sendPushNotification = async (
   subscriptions: PushSubscription[],
   notification: NotificationOptions & { title?: string },
   options: SendOptions = {}
) => {
   const errors: unknown[] = [];
   const delivered = await Promise.all(
      subscriptions.map(async (subscription) => {
         try {
            await sendWithRetries(subscription, JSON.stringify(notification), options);
            return true;
         } catch (error) {
            console.log(error);
            if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
               await deletePushSubscription(error.endpoint);
            } else {
               errors.push(error);
            }
            return false;
         }
      })
   );
   return { errors, canSendAgain: !delivered.includes(true) && errors.length > 0 && errors.every(canRetry) };
};
