import { useEffect, useRef } from "react";

import { isInstalledApp } from "~/utils/isInstalledApp";

import { usePushSubscriptionContext } from "./PushSubscriptionContext";
import { PushSubscriptionError } from "./ResponsiveAppBar/PushSubscription";
import { Button } from "./ui/button";
import { Dialog, DialogFooter, DialogHeading } from "./ui/dialog";
import { Typography } from "./ui/typography";

const NEVER_ASK_KEY = "push-never-ask";
const CHECKED_KEY = "push-checked";

/**
 * Asks the user to turn on push when they open the installed app and it's off on this device. It needs a button, because
 * Safari and Firefox don't let a page ask for permission before the user has clicked on something.
 */
export const AskForPushDialog = () => {
   const ref = useRef<HTMLDialogElement>(null);
   const { isOn, subscribe, isSubscribing } = usePushSubscriptionContext();

   useEffect(() => {
      if (isOn === undefined || !isInstalledApp()) return;
      // Kept until the app is closed, so it doesn't ask again when the page is loaded again or push is turned off
      if (sessionStorage.getItem(CHECKED_KEY)) return;
      sessionStorage.setItem(CHECKED_KEY, "true");
      if (!isOn && !localStorage.getItem(NEVER_ASK_KEY)) ref.current?.showModal();
   }, [isOn]);

   const turnOn = async () => {
      if (await subscribe()) ref.current?.close();
   };

   return (
      <Dialog ref={ref}>
         <DialogHeading>Vil du skru på push notifikasjoner?</DialogHeading>
         <Typography className="mb-2">
            Da får du beskjed på denne enheten når det skjer noe nytt i Gata. Du kan skru dem av og på under «Rediger
            profil» i menyen.
         </Typography>
         <PushSubscriptionError />
         <DialogFooter className="flex-wrap">
            <Button onClick={() => void turnOn()} isLoading={isSubscribing}>
               Skru på
            </Button>
            <Button variant="ghost" onClick={() => ref.current?.close()}>
               Ikke nå
            </Button>
            <Button
               variant="ghost"
               onClick={() => {
                  localStorage.setItem(NEVER_ASK_KEY, "true");
                  ref.current?.close();
               }}
            >
               Ikke spør igjen
            </Button>
         </DialogFooter>
      </Dialog>
   );
};
