import webpush, { WebPushError, type PushSubscription } from "web-push";

import { deletePushSubscription } from "../db/pushSubscriptions";

export const sendPushNotification = async (
   subscriptions: PushSubscription[],
   notification: NotificationOptions & { title?: string },
   /** How long the push service keeps trying if the device is offline. The default is four weeks. */
   timeToLiveSeconds?: number
) => {
   await Promise.all(
      subscriptions.map((subscription) =>
         webpush
            .sendNotification(subscription, JSON.stringify(notification), {
               timeout: 10_000,
               TTL: timeToLiveSeconds,
               headers: { "Content-Type": "application/json" },
               vapidDetails: {
                  privateKey: process.env.PWA_PRIVATE_KEY,
                  publicKey: process.env.PWA_PUBLIC_KEY,
                  subject: "mailto:admin@gataersamla.no",
               },
            })
            .catch(async (error) => {
               console.log(error);
               if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
                  await deletePushSubscription(error.endpoint);
               }
            })
      )
   );
};
