import { useEffect, useRef } from "react";

import { isPushSupported, usePushSubscriptionContext } from "./PushSubscriptionContext";
import { PushSubscriptionError } from "./ResponsiveAppBar/PushSubscription";
import { Button } from "./ui/button";
import { Dialog, DialogFooter, DialogHeading } from "./ui/dialog";
import { Typography } from "./ui/typography";

const DISMISSED_KEY = "push-lost-dismissed";

/**
 * Asks the user to turn push on again when it has stopped working. It needs a button, because Safari and Firefox don't
 * let a page ask for permission before the user has clicked on something.
 */
export const PushLostDialog = ({ pushLostAt }: { pushLostAt: Date }) => {
   const ref = useRef<HTMLDialogElement>(null);
   const { subscribe, isSubscribing } = usePushSubscriptionContext();
   const lostAt = pushLostAt.toISOString();

   useEffect(() => {
      if (isPushSupported() && localStorage.getItem(DISMISSED_KEY) !== lostAt && !ref.current?.open) {
         ref.current?.showModal();
      }
   }, [lostAt]);

   return (
      // Saved on the device, so "Ikke nå" on one device doesn't stop the others from asking
      <Dialog ref={ref} onClose={() => localStorage.setItem(DISMISSED_KEY, lostAt)}>
         <DialogHeading>Skru på push notifikasjoner igjen?</DialogHeading>
         <Typography className="mb-2">
            Push notifikasjonene dine har sluttet å virke, så du går glipp av nytt fra Gata.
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
