import { FileText, Image, Newspaper, PartyPopper, Vote } from "lucide-react";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { href, Link } from "react-router";

import type { Activity } from "~/.server/db/eventOverview";
import { AvatarUser } from "~/components/AvatarUser";
import { CloudImage } from "~/components/CloudImage";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";

import { getNewsItemId } from "./News";

type Props = {
   activities: Activity[];
};

// Few enough that the news below are easy to find
const INITIALLY_VISIBLE = 5;

export const ActivityFeed = ({ activities }: Props) => {
   const titleId = useId();
   const [showAll, setShowAll] = useState(false);
   const visibleActivities = showAll ? activities : activities.slice(0, INITIALLY_VISIBLE);
   return (
      <section className="space-y-4">
         <Typography variant="h2" id={titleId}>
            Siste aktivitet
         </Typography>
         {activities.length === 0 ? (
            <Typography>Ingen aktivitet enda</Typography>
         ) : (
            <ul aria-labelledby={titleId} className="rounded-xl border divide-y overflow-hidden">
               {visibleActivities.map((activity) => (
                  <li key={`${activity.type}-${activity.id}`}>
                     <ActivityItem activity={activity} />
                  </li>
               ))}
            </ul>
         )}
         {visibleActivities.length < activities.length ? (
            <Button type="button" variant="outline" onClick={() => setShowAll(true)}>
               Vis mer
            </Button>
         ) : null}
      </section>
   );
};

const ActivityItem = ({ activity }: { activity: Activity }) => {
   if (activity.type === "news") {
      return (
         <ActivityLink
            to={`#${getNewsItemId(activity.id)}`}
            icon={<Newspaper />}
            title="Ny nyhet"
            source="Nyheter"
            dateTime={activity.dateTime}
         >
            <Typography className="wrap-break-word">{activity.title}</Typography>
         </ActivityLink>
      );
   }
   if (activity.type === "document") {
      return (
         <ActivityLink
            to={href("/reportInfo/:reportId", { reportId: activity.id })}
            icon={<FileText />}
            title={activity.isNew ? "Nytt dokument" : "Dokument oppdatert"}
            source="Aktuelle dokumenter"
            dateTime={activity.dateTime}
         >
            <Typography className="wrap-break-word">{activity.title}</Typography>
         </ActivityLink>
      );
   }
   if (activity.type === "recap") {
      return (
         <ActivityLink
            to={href("/recap/:year", { year: activity.id.toString() })}
            icon={<PartyPopper />}
            title={`Gata ${activity.id} er klar`}
            source="Årsoppsummering"
            dateTime={activity.dateTime}
         >
            <Typography>Se hva vi har gjort i året som gikk</Typography>
         </ActivityLink>
      );
   }
   const eventId = activity.eventId.toString();
   if (activity.type === "post") {
      return (
         <ActivityLink
            to={`${href("/event/:eventId", { eventId })}?messageId=${activity.id}`}
            icon={<AvatarUser className="size-10" user={activity.user} />}
            title={`${activity.user.name} skrev et innlegg`}
            source={activity.eventTitle}
            dateTime={activity.dateTime}
         >
            <Typography className="line-clamp-3 whitespace-pre-line wrap-break-word">{activity.message}</Typography>
         </ActivityLink>
      );
   }
   if (activity.type === "poll") {
      return (
         <ActivityLink
            to={`${href("/event/:eventId/polls", { eventId })}?pollId=${activity.id}`}
            icon={<Vote />}
            title="Ny avstemning"
            source={activity.eventTitle}
            dateTime={activity.dateTime}
         >
            <Typography className="wrap-break-word">{activity.name}</Typography>
         </ActivityLink>
      );
   }
   return (
      <ActivityLink
         to={href("/event/:eventId/images", { eventId })}
         icon={<Image />}
         title={activity.numberOfPhotos === 1 ? "1 nytt bilde" : `${activity.numberOfPhotos} nye bilder`}
         source={activity.eventTitle}
         dateTime={activity.dateTime}
      >
         <div className="flex gap-2 pt-1">
            {activity.thumbnails.map((thumbnail) => (
               <div key={thumbnail.cloudId} className="size-16 sm:size-24 overflow-hidden">
                  <CloudImage cloudImage={thumbnail} />
               </div>
            ))}
         </div>
      </ActivityLink>
   );
};

type ActivityLinkProps = {
   to: string;
   icon: ReactNode;
   title: string;
   /** Where it happened, like the title of the event */
   source: string;
   dateTime: Date;
   children: ReactNode;
};

const ActivityLink = ({ to, icon, title, source, dateTime, children }: ActivityLinkProps) => {
   return (
      <Link to={to} className="flex gap-3 p-4 hover:bg-accent">
         <div className="size-10 shrink-0 flex items-center justify-center">{icon}</div>
         <div className="min-w-0 grow">
            <Typography className="font-medium">{title}</Typography>
            <Typography variant="mutedText" className="wrap-break-word">
               {source} · <ActivityTime dateTime={dateTime} />
            </Typography>
            {children}
         </div>
      </Link>
   );
};

const timeFormat = new Intl.DateTimeFormat("nb-NO", {
   day: "numeric",
   month: "short",
   year: "numeric",
   hour: "2-digit",
   minute: "2-digit",
   timeZone: "Europe/Oslo",
});

const ActivityTime = ({ dateTime }: { dateTime: Date }) => {
   return (
      // Node and the browser can have different versions of the Norwegian date format
      <time dateTime={dateTime.toISOString()} suppressHydrationWarning>
         {timeFormat.format(dateTime)}
      </time>
   );
};
