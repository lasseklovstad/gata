import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { href, useFetcher } from "react-router";

import type { action } from "~/routes/subscribe";

const pushSubscriptionContext = createContext<PushSubscriptionContext | undefined>(undefined);

type PushSubscriptionContext = {
   subscription: PushSubscription | null;
   error: string;
   isSubscribing: boolean;
   subscribe: () => Promise<void>;
   unsubscribe: () => Promise<void>;
};

/** On iPhone, only the app on the home screen has push */
export const isPushSupported = () =>
   "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

type Props = {
   children: ReactNode;
   pwaPublicKey: string;
   /** The server has no working subscription, even if the browser still has one */
   isPushLost: boolean;
};

export const PushSubscriptionProvider = ({ children, pwaPublicKey, isPushLost }: Props) => {
   const [subscription, setSubscription] = useState<PushSubscription | null>(null);
   const [error, setError] = useState("");
   const [isSubscribing, setIsSubscribing] = useState(false);

   const fetcher = useFetcher<typeof action>();

   useEffect(() => {
      if (isPushSupported()) {
         void navigator.serviceWorker.ready.then(async (registration) => {
            await registration.pushManager.getSubscription().then((sub) => {
               setSubscription(sub);
            });
         });
      } else {
         setError(
            "Din nettleser støtter ikke pushnotifikasjoner. Prøv å oppdatere til nyeste versjon av nettleseren. Hvis du bruker Iphone må du legge til nettsiden til Hjem-skjerm for å kunne bruke pushnotifkasjoner og påse at du har nyeste versjon av iOS. Spør Lasse..."
         );
      }
   }, []);

   const subscribe = async () => {
      // Keeps the message about what to do instead
      if (!isPushSupported()) return;
      setError("");
      setIsSubscribing(true);
      try {
         // First, since Safari and Firefox only ask right after a click
         const permission = await Notification.requestPermission();
         if (permission !== "granted") {
            throw new Error("Du har ikke gitt tillatelse til notifikasjoner.");
         }
         const { pushManager } = await navigator.serviceWorker.ready;
         // The browser can keep a subscription that no longer works, and would return the same one again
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
      } catch (error) {
         setError(error instanceof Error ? error.message : String(error));
      } finally {
         setIsSubscribing(false);
      }
   };

   const unsubscribe = async () => {
      if (!subscription) return;
      try {
         // The server first. Otherwise, a failed request looks like push stopped working, and the user is asked to turn it on
         const response = await fetch(href("/subscribe"), {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(subscription),
         });
         if (!response.ok) {
            throw new Error(`The server answered ${response.status}`);
         }
         await subscription.unsubscribe();
         setSubscription(null);
      } catch (error) {
         console.error("Failed to unsubscribe the user: ", error);
      }
   };

   return (
      <pushSubscriptionContext.Provider
         value={{ subscription: isPushLost ? null : subscription, error, isSubscribing, subscribe, unsubscribe }}
      >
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
