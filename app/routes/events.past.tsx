import { Calendar } from "lucide-react";
import { useId } from "react";
import { href, Link } from "react-router";

import { getPastEvents } from "~/.server/db/eventOverview";
import { PageLayout } from "~/components/PageLayout";
import { Typography } from "~/components/ui/typography";
import { getRequiredUser } from "~/utils/auth.server";
import { formatDateRange, getDateInNorway } from "~/utils/date.utils";
import { transformCloudflare } from "~/utils/file.utils";
import { RoleName } from "~/utils/roleUtils";

import type { Route } from "./+types/events.past";

export const meta = () => [{ title: "Tidligere arrangementer - Gata" }];

export const loader = async ({ request }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   return { events: await getPastEvents(loggedInUser.id, getDateInNorway(new Date())) };
};

export default function PastEvents({ loaderData: { events } }: Route.ComponentProps) {
   const titleId = useId();
   return (
      <PageLayout className="space-y-4">
         <Typography variant="h1" id={titleId}>
            Tidligere arrangementer
         </Typography>
         {events.length === 0 ? (
            <Typography>Ingen tidligere arrangementer</Typography>
         ) : (
            <ul aria-labelledby={titleId} className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
               {events.map((event) => (
                  <li key={event.id}>
                     <Link
                        to={href("/event/:eventId", { eventId: event.id.toString() })}
                        className="block h-full rounded-xl border overflow-hidden shadow-xs hover:bg-accent"
                     >
                        {event.coverUrl ? (
                           <img
                              src={transformCloudflare(event.coverUrl, 800)}
                              alt=""
                              loading="lazy"
                              className="h-40 w-full object-cover"
                           />
                        ) : (
                           <div className="h-40 flex items-center justify-center text-white bg-linear-to-br from-slate-700 via-slate-600 to-slate-800">
                              <Calendar className="size-10" />
                           </div>
                        )}
                        <div className="p-4">
                           <Typography variant="h5" as="h2" className="wrap-break-word">
                              {event.title}
                           </Typography>
                           <Typography variant="mutedText" className="first-letter:uppercase">
                              {formatDateRange(event.startDate, event.endDate)}
                           </Typography>
                        </div>
                     </Link>
                  </li>
               ))}
            </ul>
         )}
      </PageLayout>
   );
}
