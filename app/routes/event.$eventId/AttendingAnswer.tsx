import { Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { EventParticipant } from "~/.server/db/gataEvent";
import { Button } from "~/components/ui/button";
import { Dialog, DialogFooter, DialogHeading } from "~/components/ui/dialog";
import { FormControl, FormDescription, FormItem, FormLabel, FormProvider } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { NativeSelect } from "~/components/ui/native-select";
import { useDialog } from "~/utils/dialogUtils";
import { maxReasonLength } from "~/utils/schemas/eventSchema";

import { getAttendingStatus } from "./attendingStatus";
import type { action } from "./route";

type Props = {
   participant: EventParticipant | undefined;
};

export const AttendingAnswer = ({ participant }: Props) => {
   const [isOpen, setIsOpen] = useState(false);
   const status = getAttendingStatus(participant);
   const answer = status === "going" ? "Skal" : "Kan ikke";
   return (
      <>
         {status ? (
            <Button
               type="button"
               variant="outline"
               className="gap-2"
               aria-label={`Endre svar: ${answer}`}
               onClick={() => setIsOpen(true)}
            >
               {answer}
               <Pencil className="size-4" />
            </Button>
         ) : (
            <Button type="button" onClick={() => setIsOpen(true)}>
               Si ifra om du kommer
            </Button>
         )}
         {/* Mounted when opened, so the form always starts from the saved answer */}
         {isOpen ? <AttendingAnswerDialog participant={participant} onClose={() => setIsOpen(false)} /> : null}
      </>
   );
};

const AttendingAnswerDialog = ({ participant, onClose }: Props & { onClose: () => void }) => {
   const fetcher = useFetcher<typeof action>();
   const { dialogRef, close } = useDialog({ defaultOpen: true });
   const [status, setStatus] = useState(getAttendingStatus(participant) ?? "");

   useEffect(() => {
      if (fetcher.data?.ok && fetcher.state === "idle") {
         close();
      }
   }, [close, fetcher.data, fetcher.state]);

   return (
      <Dialog ref={dialogRef} onClose={onClose}>
         <DialogHeading>Kommer du?</DialogHeading>
         <fetcher.Form method="PUT">
            <FormProvider>
               <FormItem name="status">
                  <FormLabel>Svar</FormLabel>
                  <FormControl
                     render={(props) => (
                        <NativeSelect
                           {...props}
                           required
                           value={status}
                           onChange={(event) => setStatus(event.target.value)}
                        >
                           <option value="" disabled>
                              Ikke valgt
                           </option>
                           <option value="going">Skal</option>
                           <option value="notGoing">Kan ikke</option>
                        </NativeSelect>
                     )}
                  />
               </FormItem>
               {status === "notGoing" ? (
                  <FormItem name="reason">
                     <FormLabel>Hvorfor kan du ikke? (valgfritt)</FormLabel>
                     <FormControl
                        render={(props) => (
                           <Input
                              {...props}
                              defaultValue={participant?.notAttendingReason ?? ""}
                              maxLength={maxReasonLength}
                              autoComplete="off"
                           />
                        )}
                     />
                     <FormDescription>Alle som kan se arrangementet kan se grunnen</FormDescription>
                  </FormItem>
               ) : null}
               {participant?.unsubscribed ? null : <input hidden readOnly name="subscribed" value="on" />}
            </FormProvider>
            <DialogFooter>
               <Button type="submit" name="intent" value="updateParticipating" isLoading={fetcher.state !== "idle"}>
                  Lagre
               </Button>
               <Button type="button" variant="ghost" onClick={close}>
                  Avbryt
               </Button>
            </DialogFooter>
         </fetcher.Form>
      </Dialog>
   );
};
