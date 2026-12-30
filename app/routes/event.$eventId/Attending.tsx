import { Bell } from "lucide-react";
import { useId } from "react";
import { useFetcher } from "react-router";

import type { EventParticipant } from "~/.server/db/gataEvent";
import type { User } from "~/.server/db/user";
import { AvatarUser } from "~/components/AvatarUser";
import { AvatarUserList } from "~/components/AvatarUserList";
import { usePushSubscriptionContext } from "~/components/PushSubscriptionContext";
import { PushSubscription } from "~/components/ResponsiveAppBar/PushSubscription";
import { Button } from "~/components/ui/button";
import { Dialog, DialogCloseButton, DialogHeading } from "~/components/ui/dialog";
import { FormControl, FormDescription, FormItem, FormLabel } from "~/components/ui/form";
import { Switch } from "~/components/ui/switch";
import { Typography } from "~/components/ui/typography";
import { useDialog } from "~/utils/dialogUtils";

import { AttendingAnswer } from "./AttendingAnswer";
import { getAttendingStatus } from "./attendingStatus";

type Props = {
   eventParticipants: EventParticipant[];
   loggedInUser: User;
};

export const Attending = ({ eventParticipants, loggedInUser }: Props) => {
   const { subscription } = usePushSubscriptionContext();
   const dialog = useDialog({ defaultOpen: false });
   const notAttendingTitleId = useId();
   const fetcher = useFetcher();
   const loggedInParticipant = eventParticipants.find((participant) => participant.userId === loggedInUser.id);
   const usersAttending = eventParticipants
      .filter((participant) => participant.isParticipating)
      .map((participant) => participant.user);
   const participantsNotAttending = eventParticipants.filter((participant) => !participant.isParticipating);

   // The action saves the whole answer, so the current one is sent along
   const saveSubscribed = (subscribed: boolean) =>
      void fetcher.submit(
         {
            intent: "updateParticipating",
            status: getAttendingStatus(loggedInParticipant) ?? "",
            reason: loggedInParticipant?.notAttendingReason ?? "",
            // Like a checkbox, it is left out when off
            ...(subscribed ? { subscribed: "on" } : {}),
         },
         { method: "PUT" }
      );

   return (
      <div className="flex flex-col gap-2">
         <div className="flex gap-4 items-center">
            <AttendingAnswer participant={loggedInParticipant} />

            {eventParticipants.length ? (
               <Button
                  variant={"outline"}
                  className="flex gap-2"
                  aria-label={`Se deltakere som deltar (${usersAttending.length})`}
                  onClick={dialog.open}
                  type="button"
               >
                  {usersAttending.length === 0 ? (
                     "Ingen deltakere"
                  ) : (
                     <>
                        <AvatarUserList
                           aria-label="Personer som deltar"
                           className="justify-end"
                           users={usersAttending}
                        />
                        {usersAttending.length}
                     </>
                  )}
               </Button>
            ) : null}
            <Dialog ref={dialog.dialogRef}>
               <DialogHeading>Deltakere som deltar ({usersAttending.length})</DialogHeading>
               <DialogCloseButton onClose={dialog.close} />
               <ul className="flex flex-col gap-2">
                  {usersAttending.map((user) => {
                     return (
                        <li key={user.id} className="flex gap-2 items-center">
                           <AvatarUser user={user} />
                           {user.name}
                        </li>
                     );
                  })}
               </ul>
               {participantsNotAttending.length > 0 ? (
                  <>
                     <Typography variant="h2" id={notAttendingTitleId}>
                        Kan ikke
                     </Typography>
                     <ul className="flex flex-col gap-2" aria-labelledby={notAttendingTitleId}>
                        {participantsNotAttending.map(({ user, notAttendingReason }) => {
                           return (
                              <li key={user.id} className="flex gap-2 items-center">
                                 <AvatarUser user={user} />
                                 <div className="min-w-0">
                                    {user.name}
                                    {notAttendingReason ? (
                                       <Typography variant="mutedText" className="wrap-break-word">
                                          {notAttendingReason}
                                       </Typography>
                                    ) : null}
                                 </div>
                              </li>
                           );
                        })}
                     </ul>
                  </>
               ) : null}
            </Dialog>
         </div>
         {loggedInParticipant?.notAttendingReason ? (
            <Typography variant="mutedText" className="wrap-break-word">
               Grunn: {loggedInParticipant.notAttendingReason}
            </Typography>
         ) : null}
         {subscription ? (
            <FormItem name="subscribed">
               <div className="p-1 flex justify-between items-center w-fit gap-2">
                  <FormLabel className="flex gap-2 items-center">
                     <Bell /> Notifikasjoner
                  </FormLabel>
                  <FormControl
                     render={(props) => (
                        <Switch
                           {...props}
                           defaultChecked={!loggedInParticipant?.unsubscribed}
                           onCheckedChange={saveSubscribed}
                        />
                     )}
                  />
               </div>
               <FormDescription>Skru av push notifikasjoner</FormDescription>
            </FormItem>
         ) : (
            <PushSubscription />
         )}
      </div>
   );
};
