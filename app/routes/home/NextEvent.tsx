import { useId } from "react";
import { href, Link, useFetcher } from "react-router";

import { AvatarUserList } from "~/components/AvatarUserList";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import type { action } from "~/routes/event.$eventId/route";
import { formatCountdown, formatLongDate } from "~/utils/date.utils";

import type { MemberHomeData } from "./route";

type Props = {
   event: NonNullable<MemberHomeData["nextEvent"]>;
   today: string;
   loggedInUserId: string;
};

export const NextEvent = ({ event, today, loggedInUserId }: Props) => {
   const titleId = useId();
   const attending = event.answers.filter((answer) => answer.isParticipating);
   const ownAnswer = event.answers.find((answer) => answer.id === loggedInUserId);
   return (
      <article aria-labelledby={titleId} className="rounded-xl border shadow-xs p-4 md:p-6 space-y-4">
         <div className="flex justify-between gap-x-4 gap-y-1 flex-wrap-reverse">
            <div className="min-w-0">
               <Typography variant="h3" id={titleId} className="wrap-break-word">
                  <Link
                     to={href("/event/:eventId", { eventId: event.id.toString() })}
                     className="underline-offset-4 hover:underline"
                  >
                     {event.title}
                  </Link>
               </Typography>
               <Typography className="first-letter:uppercase">
                  {formatLongDate(event.startDate)}
                  {event.startTime ? ` kl. ${event.startTime}` : null}
               </Typography>
            </div>
            <Typography variant="h4" as="p" className="text-primary">
               {formatCountdown(event.startDate, today)}
            </Typography>
         </div>
         <div className="flex items-center justify-between gap-4 flex-wrap">
            <AnswerButtons
               // Start over if another event becomes the next one
               key={event.id}
               eventId={event.id}
               isParticipating={ownAnswer?.isParticipating ?? undefined}
            />
            {attending.length > 0 ? (
               <div className="flex items-center gap-2">
                  <AvatarUserList aria-label="Personer som kommer" users={attending} />
                  {attending.length} kommer
               </div>
            ) : (
               <Typography variant="mutedText">Ingen har sagt at de kommer enda</Typography>
            )}
         </div>
      </article>
   );
};

type AnswerButtonsProps = {
   eventId: number;
   isParticipating: boolean | undefined;
};

const AnswerButtons = ({ eventId, isParticipating }: AnswerButtonsProps) => {
   const fetcher = useFetcher<typeof action>();
   const savedStatus = isParticipating === undefined ? undefined : isParticipating ? "going" : "notGoing";
   const status = fetcher.formData?.get("status") ?? savedStatus;

   const renderButton = (value: "going" | "notGoing", label: string) => {
      const isChosen = status === value;
      return (
         <Button
            // Saving "Kan ikke" again would remove the reason given on the event page
            type={isChosen ? "button" : "submit"}
            name="status"
            value={value}
            variant={isChosen ? "default" : "outline"}
            aria-pressed={isChosen}
         >
            {label}
         </Button>
      );
   };

   return (
      <fetcher.Form
         method="PUT"
         action={href("/event/:eventId", { eventId: eventId.toString() })}
         className="flex gap-2"
         aria-label="Kommer du?"
      >
         <input type="hidden" name="intent" value="updateParticipating" />
         {renderButton("going", "Kommer")}
         {renderButton("notGoing", "Kan ikke")}
      </fetcher.Form>
   );
};
