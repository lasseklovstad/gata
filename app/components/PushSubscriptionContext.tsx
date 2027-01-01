import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { href, useFetcher } from "react-router";

import type { action } from "~/routes/subscribe";
import { getLostEndpoint, getPushDevice, savePushDevice } from "~/utils/pushLost";

const TURN_ON_FAILED = "Kunne ikke skru på notifikasjoner";

const pushSubscriptionContext = createContext<PushSubscriptionContext | undefined>(undefined);

type PushError = { title: string; description: string };

type PushSubscriptionContext = {
   subscription: PushSubscription | null;
   /** Set when push has stopped working on this device. A new loss has a new id */
   pushLostId: string | null;
   error: PushError | null;
   isSubscribing: boolean;
   subscribe: () => Promise<void>;
   unsubscribe: () => Promise<void>;
};

/** Registers again in case it failed when the page loaded. Otherwise, `ready` would never answer */
const getServiceWorker = async () => {
   await navigator.serviceWorker.register("/sw.js");
   return navigator.serviceWorker.ready;
};

/** On iPhone, only the app on the home screen has push */
const isPushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

type Props = {
   children: ReactNode;
   pwaPublicKey: string;
   /** The logged in user's devices with push, according to the server */
   pushEndpoints: string[];
   /** Undefined when logged out */
   userId: string | undefined;
};

export const PushSubscriptionProvider = ({ children, pwaPublicKey, pushEndpoints, userId }: Props) => {
   // Undefined until the browser has answered
   const [subscription, setSubscription] = useState<PushSubscription | null>();
   const [error, setError] = useState<PushError | null>(null);
   const [isSubscribing, setIsSubscribing] = useState(false);
   const isSubscribingRef = useRef(false);
   const endpoint = subscription?.endpoint;
   // Otherwise, it no longer works or belongs to someone else who uses the browser
   const isOn = endpoint !== undefined && pushEndpoints.includes(endpoint);
   const pushLostId =
      userId === undefined || subscription === undefined
         ? null
         : getLostEndpoint({
              userId,
              browserEndpoint: endpoint ?? null,
              serverEndpoints: pushEndpoints,
              device: getPushDevice(),
           });

   const fetcher = useFetcher<typeof action>();

   useEffect(() => {
      if (isPushSupported()) {
         void navigator.serviceWorker.ready.then(async (registration) => {
            await registration.pushManager.getSubscription().then((sub) => {
               setSubscription(sub);
            });
         });
      } else {
         setError({
            title: TURN_ON_FAILED,
            description:
               "Din nettleser støtter ikke pushnotifikasjoner. Prøv å oppdatere til nyeste versjon av nettleseren. Hvis du bruker Iphone må du legge til nettsiden til Hjem-skjerm for å kunne bruke pushnotifkasjoner og påse at du har nyeste versjon av iOS. Spør Lasse...",
         });
      }
   }, []);

   useEffect(() => {
      if (userId && endpoint && isOn) savePushDevice({ userId, endpoint });
   }, [userId, endpoint, isOn]);

   const subscribe = async () => {
      // Keeps the message about what to do instead
      if (!isPushSupported()) return;
      // Two at once would unsubscribe each other. A ref, since a second click can come before the next render
      if (isSubscribingRef.current) return;
      isSubscribingRef.current = true;
      setError(null);
      setIsSubscribing(true);
      try {
         // First, since Safari and Firefox only ask right after a click
         const permission = await Notification.requestPermission();
         if (permission !== "granted") {
            setError({
               title: TURN_ON_FAILED,
               description:
                  "Det ser ut som du må resette instillinger for tillatelser for denne nettsiden. Du har ikke gitt tillatelse til notifikasjoner.",
            });
            return;
         }
         const { pushManager } = await getServiceWorker();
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
         setError({
            title: TURN_ON_FAILED,
            description: `Last siden på nytt og prøv igjen. ${error instanceof Error ? error.message : String(error)}`,
         });
      } finally {
         isSubscribingRef.current = false;
         setIsSubscribing(false);
      }
   };

   const unsubscribe = async () => {
      if (!subscription || !userId) return;
      setError(null);
      // First, so the user isn't asked to turn push on again if the page closes before we're done
      savePushDevice({ userId, endpoint: null });
      try {
         const response = await fetch(href("/subscribe"), {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(subscription),
            redirect: "manual",
         });
         if (response.type === "opaqueredirect") {
            // The session has expired
            savePushDevice({ userId, endpoint: subscription.endpoint });
            window.location.assign(href("/login"));
            return;
         }
         if (!response.ok) {
            throw new Error(`The server answered ${response.status}`);
         }
      } catch (error) {
         console.error("Failed to turn off push: ", error);
         savePushDevice({ userId, endpoint: subscription.endpoint });
         setError({
            title: "Kunne ikke skru av notifikasjoner",
            description: "Sjekk at du har nett, og prøv igjen.",
         });
         return;
      }
      setSubscription(null);
      // Push is off even if this fails, since the server no longer sends anything here
      await subscription.unsubscribe().catch((error: unknown) => {
         console.error("Failed to unsubscribe the browser: ", error);
      });
   };

   return (
      <pushSubscriptionContext.Provider
         value={{
            subscription: isOn ? (subscription ?? null) : null,
            pushLostId,
            error,
            isSubscribing,
            subscribe,
            unsubscribe,
         }}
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
