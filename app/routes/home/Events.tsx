import { Calendar, History, PartyPopper, Plus } from "lucide-react";
import { useId } from "react";
import { href, Link } from "react-router";

import type { User } from "~/.server/db/user";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { formatDateRange } from "~/utils/date.utils";

import { NextEvent } from "./NextEvent";
import type { MemberHomeData } from "./route";

type Props = Pick<MemberHomeData, "today" | "nextEvent" | "upcomingEvents" | "eventsWithoutDate"> & {
   loggedInUser: User;
};

export const Events = ({ today, nextEvent, upcomingEvents, eventsWithoutDate, loggedInUser }: Props) => {
   const titleId = useId();
   return (
      <section aria-labelledby={titleId} className="space-y-4">
         <div className="flex items-center justify-between flex-wrap gap-2">
            <Typography variant="h2" id={titleId}>
               Arrangement
            </Typography>
            <Button as={Link} to="new-event">
               <Plus className="mr-1" />
               Nytt Arrangement
            </Button>
         </div>
         {nextEvent ? (
            <NextEvent event={nextEvent} today={today} loggedInUserId={loggedInUser.id} />
         ) : (
            <Typography>Ingen arrangementer med dato fremover</Typography>
         )}
         <EventList title="Kommende" events={upcomingEvents} />
         <EventList title="Uten dato" events={eventsWithoutDate} />
         <div className="flex flex-wrap gap-2">
            <Button as={Link} to={href("/events/past")} variant="outline">
               <History className="mr-2" />
               Tidligere arrangementer
            </Button>
            <Button as={Link} to={href("/recap")} variant="outline">
               <PartyPopper className="mr-2" />
               Årsoppsummering
            </Button>
         </div>
      </section>
   );
};

type EventListProps = {
   title: string;
   events: { id: number; title: string; startDate: string | null; endDate: string | null }[];
};

const EventList = ({ title, events }: EventListProps) => {
   const titleId = useId();
   if (events.length === 0) return null;
   return (
      <div className="space-y-2">
         <Typography variant="h4" as="h3" id={titleId}>
            {title}
         </Typography>
         <ul className="flex gap-2 flex-wrap" aria-labelledby={titleId}>
            {events.map((event) => (
               <li key={event.id} className="bg-orange-100 dark:bg-orange-900 rounded shadow-sm flex max-w-full">
                  <Link
                     to={href("/event/:eventId", { eventId: event.id.toString() })}
                     className="w-full flex gap-2 py-2 px-4"
                  >
                     <Calendar className="shrink-0" />
                     <span className="min-w-0 wrap-break-word">
                        {event.title}
                        {event.startDate ? (
                           <span className="block text-sm first-letter:uppercase">
                              {formatDateRange(event.startDate, event.endDate)}
                           </span>
                        ) : null}
                     </span>
                  </Link>
               </li>
            ))}
         </ul>
      </div>
   );
};
