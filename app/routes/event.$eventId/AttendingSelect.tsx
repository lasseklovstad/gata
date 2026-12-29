import { Bell } from "lucide-react";
import { useId, useRef } from "react";
import { Form, useNavigation } from "react-router";

import type { EventParticipant } from "~/.server/db/gataEvent";
import type { User } from "~/.server/db/user";
import { AvatarUser } from "~/components/AvatarUser";
import { AvatarUserList } from "~/components/AvatarUserList";
import { usePushSubscriptionContext } from "~/components/PushSubscriptionContext";
import { PushSubscription } from "~/components/ResponsiveAppBar/PushSubscription";
import { Button } from "~/components/ui/button";
import { Dialog, DialogCloseButton, DialogHeading } from "~/components/ui/dialog";
import { FormControl, FormDescription, FormItem, FormLabel } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { NativeSelect } from "~/components/ui/native-select";
import { Switch } from "~/components/ui/switch";
import { Typography } from "~/components/ui/typography";
import { useDialog } from "~/utils/dialogUtils";
import { maxReasonLength } from "~/utils/schemas/eventSchema";

type Props = {
   eventParticipants: EventParticipant[];
   loggedInUser: User;
};

export const AttendingSelect = ({ eventParticipants, loggedInUser }: Props) => {
   const { subscription } = usePushSubscriptionContext();
   const dialog = useDialog({ defaultOpen: false });
   const selectId = useId();
   const notAttendingTitleId = useId();
   const navigation = useNavigation();
   const isSaving = navigation.formData?.get("intent") === "updateParticipating";
   const $form = useRef<HTMLFormElement>(null);
   const isLoggedInUserParticipating = eventParticipants.find((participant) => participant.userId === loggedInUser.id);
   const usersAttending = eventParticipants
      .filter((participant) => participant.isParticipating)
      .map((participant) => participant.user);
   const participantsNotAttending = eventParticipants.filter((participant) => !participant.isParticipating);
   return (
      <Form method="PUT" ref={$form}>
         <div className="flex flex-col gap-2">
            <Label htmlFor={selectId}>Si ifra om du kommer</Label>
            <div className="flex gap-4 items-center">
               <NativeSelect
                  id={selectId}
                  className="w-36"
                  value={
                     isLoggedInUserParticipating?.isParticipating === null ||
                     isLoggedInUserParticipating?.isParticipating === undefined
                        ? ""
                        : isLoggedInUserParticipating.isParticipating
                          ? "going"
                          : "notGoing"
                  }
                  name="status"
                  onChange={() => $form.current?.requestSubmit()}
               >
                  <option value="" disabled>
                     Ikke valgt
                  </option>
                  <option value="going">Skal</option>
                  <option value="notGoing">Kan ikke</option>
               </NativeSelect>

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
            {isLoggedInUserParticipating?.isParticipating === false ? (
               <FormItem name="reason">
                  <FormLabel>Hvorfor kan du ikke? (valgfritt)</FormLabel>
                  <div className="flex gap-2">
                     <FormControl
                        render={(props) => (
                           <Input
                              {...props}
                              className="max-w-md"
                              defaultValue={isLoggedInUserParticipating.notAttendingReason ?? ""}
                              maxLength={maxReasonLength}
                              autoComplete="off"
                           />
                        )}
                     />
                     <Button type="submit" isLoading={isSaving}>
                        Lagre
                     </Button>
                  </div>
                  <FormDescription>Alle som kan se arrangementet kan se grunnen</FormDescription>
               </FormItem>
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
                              defaultChecked={!isLoggedInUserParticipating?.unsubscribed}
                              onCheckedChange={() => $form.current?.requestSubmit()}
                           />
                        )}
                     />
                  </div>
                  <FormDescription>Skru av push notifikasjoner</FormDescription>
               </FormItem>
            ) : (
               <>
                  <input hidden readOnly name="subscribed" value="on" />
                  <PushSubscription />
               </>
            )}
            <input hidden readOnly name="intent" value="updateParticipating" />
         </div>
      </Form>
   );
};
