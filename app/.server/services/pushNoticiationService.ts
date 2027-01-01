import { setTimeout as sleep } from "node:timers/promises";

import webpush, { WebPushError, type PushSubscription } from "web-push";

import { sendEmails } from "./email";
import { removeLostSubscription } from "../db/pushSubscriptions";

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

const emailPushLost = async (addresses: string[]) => {
   const origin = process.env.APP_ORIGIN ?? "https://gataersamla.no";
   const html = `
      <h1>Du får ikke lenger push notifikasjoner</h1>
      <p>Vi prøvde å sende deg en push notifikasjon fra Gata, men den kom ikke fram. Du får derfor ingen flere før du skrur dem på igjen.</p>
      <p><a href="${origin}/home">Åpne Gata</a>, så får du spørsmål om å skru dem på. Har du lagt Gata til på Hjem-skjermen, må du åpne appen derfra.</p>
      `;
   await sendEmails(addresses.map((to) => ({ to, subject: "Skru på push notifikasjoner fra Gata igjen", html })));
};

/**
 * Users who lose push on their last device get an email about how to turn it on again.
 * @returns the errors from the subscriptions that couldn't be reached, except those that no longer exist, and whether
 * the same notification can be sent again later without anyone getting it twice
 */
export const sendPushNotification = async (
   subscriptions: PushSubscription[],
   notification: NotificationOptions & { title?: string },
   options: SendOptions = {}
) => {
   const errors: unknown[] = [];
   const lostPush: string[] = [];
   const delivered = await Promise.all(
      subscriptions.map(async (subscription) => {
         try {
            await sendWithRetries(subscription, JSON.stringify(notification), options);
            return true;
         } catch (error) {
            console.log(error);
            if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
               const email = removeLostSubscription(error.endpoint);
               if (email) lostPush.push(email);
            } else {
               errors.push(error);
            }
            return false;
         }
      })
   );
   await emailPushLost(lostPush);
   return { errors, canSendAgain: !delivered.includes(true) && errors.length > 0 && errors.every(canRetry) };
};
