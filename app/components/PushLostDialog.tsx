import { useEffect, useRef } from "react";

import { usePushSubscriptionContext } from "./PushSubscriptionContext";
import { PushSubscriptionError } from "./ResponsiveAppBar/PushSubscription";
import { Button } from "./ui/button";
import { Dialog, DialogFooter, DialogHeading } from "./ui/dialog";
import { Typography } from "./ui/typography";

const DISMISSED_KEY = "push-lost-dismissed";

/**
 * Asks the user to turn push on again when it has stopped working. It needs a button, because Safari and Firefox don't
 * let a page ask for permission before the user has clicked on something.
 */
export const PushLostDialog = () => {
   const ref = useRef<HTMLDialogElement>(null);
   const { pushLostId, subscribe, isSubscribing } = usePushSubscriptionContext();

   useEffect(() => {
      if (pushLostId && localStorage.getItem(DISMISSED_KEY) !== pushLostId && !ref.current?.open) {
         ref.current?.showModal();
      }
   }, [pushLostId]);

   if (!pushLostId) return null;

   return (
      // Saved on the device, so "Ikke nå" on one device doesn't stop the others from asking
      <Dialog ref={ref} onClose={() => localStorage.setItem(DISMISSED_KEY, pushLostId)}>
         <DialogHeading>Skru på push notifikasjoner igjen?</DialogHeading>
         <Typography className="mb-2">
            Push notifikasjonene har sluttet å virke på denne enheten, så du går glipp av nytt fra Gata.
         </Typography>
         <PushSubscriptionError />
         <DialogFooter>
            <Button onClick={() => void subscribe()} isLoading={isSubscribing}>
               Skru på
            </Button>
            <Button variant="ghost" onClick={() => ref.current?.close()}>
               Ikke nå
            </Button>
         </DialogFooter>
      </Dialog>
   );
};
