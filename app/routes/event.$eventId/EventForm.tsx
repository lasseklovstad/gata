import { formatDate, parseISO } from "date-fns";
import { nb } from "date-fns/locale";
import { Calendar, X } from "lucide-react";
import { useId, useState } from "react";
import { DayPicker } from "react-day-picker";

import type { GataEvent } from "~/.server/db/gataEvent";
import { Button } from "~/components/ui/button";
import {
   FormControl,
   FormDescription,
   FormFieldset,
   FormItem,
   FormLabel,
   FormLegend,
   FormMessage,
} from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Typography } from "~/components/ui/typography";
import { dayPickerLabels } from "~/utils/date.utils";
import { useDialog } from "~/utils/dialogUtils";

type Props = {
   event?: GataEvent;
};

export const EventForm = ({ event }: Props) => {
   const [startDate, setStartDate] = useState(event?.startDate ? parseISO(event.startDate) : undefined);
   const [endDate, setEndDate] = useState(event?.endDate ? parseISO(event.endDate) : undefined);
   return (
      <>
         <FormItem name="title">
            <FormLabel>Tittel</FormLabel>
            <FormControl render={(props) => <Input {...props} defaultValue={event?.title} autoComplete="off" />} />
            <FormMessage />
         </FormItem>
         <FormItem name="description">
            <FormLabel>Beskrivelse</FormLabel>
            <FormControl
               render={(props) => <Textarea {...props} defaultValue={event?.description} autoComplete="off" />}
            />
            <FormMessage />
         </FormItem>
         <FormItem name="visibility">
            <FormFieldset>
               <FormLegend className="mb-2">Velg synlighet</FormLegend>
               <div className="flex gap-2 mb-2">
                  <Label className="flex items-center gap-2 cursor-pointer">
                     <input
                        className="size-4"
                        type="radio"
                        name="visibility"
                        value="everyone"
                        defaultChecked={!event || event.visibility === "everyone"}
                     />
                     Alle
                  </Label>
                  <Label className="flex items-center gap-2 cursor-pointer">
                     <input
                        className="size-4"
                        type="radio"
                        name="visibility"
                        value="event-organizers"
                        defaultChecked={event?.visibility === "event-organizers"}
                     />
                     Arrangører
                  </Label>
               </div>
               <FormDescription>Hvis du velger alle vil det sendes ut en notifikasjon til alle i Gata</FormDescription>
            </FormFieldset>
            <FormMessage />
         </FormItem>
         <div className="flex gap-8">
            <DatePicker name="startDate" label="Startdato" date={startDate} onChange={setStartDate} />
            <FormItem name="startTime" className="w-[100px]">
               <FormLabel>Starttidspunkt</FormLabel>
               <FormControl
                  render={(props) => (
                     <Input {...props} defaultValue={event?.startTime ?? ""} type="time" autoComplete="off" />
                  )}
               />
               <FormMessage />
            </FormItem>
         </div>
         <DatePicker
            name="endDate"
            label="Sluttdato (valgfritt)"
            date={endDate}
            onChange={setEndDate}
            firstDate={startDate}
            canRemove
         />
      </>
   );
};

type DatePickerProps = {
   name: string;
   label: string;
   date: Date | undefined;
   onChange: (date: Date | undefined) => void;
   /** Earlier dates can't be chosen */
   firstDate?: Date;
   canRemove?: boolean;
};

const DatePicker = ({ name, label, date, onChange, firstDate, canRemove }: DatePickerProps) => {
   const currentYear = new Date().getFullYear();
   const dialog = useDialog({ defaultOpen: false });
   const titleId = useId();
   return (
      <FormItem name={name}>
         <FormLabel>{label}</FormLabel>
         <div className="flex gap-2 items-center relative">
            <FormControl
               render={(props) => (
                  <Input
                     {...props}
                     type="date"
                     readOnly
                     className={canRemove ? "w-auto" : undefined}
                     value={date ? formatDate(date, "yyyy-MM-dd") : ""}
                  />
               )}
            />
            <Button size="icon" variant="ghost" type="button" onClick={dialog.open}>
               <Calendar />
               <span className="sr-only">Åpne kalender for {label.toLowerCase()}</span>
            </Button>
            {canRemove && date ? (
               <Button size="icon" variant="ghost" type="button" onClick={() => onChange(undefined)}>
                  <X />
                  <span className="sr-only">Fjern {label.toLowerCase()}</span>
               </Button>
            ) : null}
            <dialog
               aria-labelledby={titleId}
               ref={dialog.dialogRef}
               className="bg-background shadow-2xl rounded p-4 border"
            >
               <div className="flex justify-between items-center">
                  <Typography variant="h3" id={titleId}>
                     Velg dato
                  </Typography>
                  <Button type="button" variant="ghost" size="icon" onClick={dialog.close}>
                     <X />
                     <span className="sr-only">Lukk</span>
                  </Button>
               </div>
               <DayPicker
                  // Opens on the month of the first date when that is changed
                  key={firstDate?.valueOf()}
                  className="m-0 mt-2"
                  locale={nb}
                  mode="single"
                  labels={dayPickerLabels}
                  selected={date}
                  defaultMonth={date ?? firstDate}
                  disabled={firstDate ? { before: firstDate } : undefined}
                  onSelect={(selectedDate) => {
                     dialog.close();
                     onChange(selectedDate);
                  }}
                  captionLayout="dropdown"
                  startMonth={new Date(currentYear, 0)}
                  endMonth={new Date(currentYear + 5, 0)}
               />
            </dialog>
         </div>
         <FormMessage />
      </FormItem>
   );
};
