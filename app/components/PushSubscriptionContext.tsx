import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import type { action } from "~/routes/subscribe";

const pushSubscriptionContext = createContext<PushSubscriptionContext | undefined>(undefined);

type PushSubscriptionContext = {
   /** If the user has push on this device. Undefined until the browser has answered, or if it doesn't support push */
   isOn: boolean | undefined;
   error: string;
   isSubscribing: boolean;
   /** @returns if push was turned on */
   subscribe: () => Promise<boolean>;
   unsubscribe: () => Promise<void>;
};

/** On iPhone, only the app on the home screen has push */
const isPushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

type Props = {
   children: ReactNode;
   pwaPublicKey: string;
   /** The logged in user's devices with push, according to the server */
   pushEndpoints: string[];
};

export const PushSubscriptionProvider = ({ children, pwaPublicKey, pushEndpoints }: Props) => {
   const [subscription, setSubscription] = useState<PushSubscription | null>();
   const [error, setError] = useState("");
   const [isSubscribing, setIsSubscribing] = useState(false);
   // The browser can keep a subscription that the server has removed because it no longer works, or that the user has
   // blocked in the settings on the device
   const isOn =
      subscription === undefined
         ? undefined
         : subscription !== null &&
           Notification.permission === "granted" &&
           pushEndpoints.includes(subscription.endpoint);

   const fetcher = useFetcher<typeof action>();

   useEffect(() => {
      if (isPushSupported()) {
         void navigator.serviceWorker.ready.then(async ({ pushManager }) => {
            setSubscription(await pushManager.getSubscription());
         });
      } else {
         setError(
            "Din nettleser støtter ikke pushnotifikasjoner. Prøv å oppdatere til nyeste versjon av nettleseren. Hvis du bruker Iphone må du legge til nettsiden til Hjem-skjerm for å kunne bruke pushnotifkasjoner og påse at du har nyeste versjon av iOS. Spør Lasse..."
         );
      }
   }, []);

   const subscribe = async () => {
      // Keeps the message about what to do instead
      if (!isPushSupported()) return false;
      setError("");
      setIsSubscribing(true);
      try {
         // First, since Safari and Firefox only ask right after a click
         if ((await Notification.requestPermission()) !== "granted") {
            setError(
               "Du har ikke gitt tillatelse til notifikasjoner. Får du ikke spørsmål om det, må du tillate dem i innstillingene på enheten."
            );
            return false;
         }
         // Fails if it can't be registered. Otherwise, `ready` would never answer
         await navigator.serviceWorker.register("/sw.js");
         const { pushManager } = await navigator.serviceWorker.ready;
         // Otherwise, the browser could return an old subscription that no longer works
         await (await pushManager.getSubscription())?.unsubscribe();
         const newSubscription = await pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: pwaPublicKey,
         });
         await fetcher.submit(JSON.stringify(newSubscription), {
            action: "/subscribe",
            encType: "application/json",
            preventScrollReset: true,
            method: "POST",
         });
         setSubscription(newSubscription);
         return true;
      } catch (error) {
         setError(`Last siden på nytt og prøv igjen. ${String(error)}`);
         return false;
      } finally {
         setIsSubscribing(false);
      }
   };

   const unsubscribe = async () => {
      if (!subscription) return;
      await subscription
         .unsubscribe()
         .then(async () => {
            setSubscription(null);
            await fetcher.submit(JSON.stringify(subscription), {
               action: "/subscribe",
               encType: "application/json",
               preventScrollReset: true,
               method: "DELETE",
            });
         })
         .catch((error) => {
            console.error("Failed to unsubscribe the user: ", error);
         });
   };

   return (
      <pushSubscriptionContext.Provider value={{ isOn, error, isSubscribing, subscribe, unsubscribe }}>
         {children}
      </pushSubscriptionContext.Provider>
   );
};

export const usePushSubscriptionContext = () => {
   const context = useContext(pushSubscriptionContext);
   if (!context) {
      throw new Error("Could not find context pushSubscriptionContext");
   }
   return context;
};
