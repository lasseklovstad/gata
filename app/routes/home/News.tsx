import { Plus, Calendar } from "lucide-react";
import { useId } from "react";
import { Link, Outlet } from "react-router";

import type { GataReport } from "db/schema";
import type { User } from "~/.server/db/user";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";

import { NewsItem } from "./NewsItem";
import { PageLayout } from "../../components/PageLayout";

type NewsProps = {
   reports: Pick<GataReport, "id" | "title" | "content" | "createdBy" | "lastModifiedDate">[];
   loggedInUser: User;
   events: { id: number; title: string }[];
};

export const News = ({ reports, loggedInUser, events }: NewsProps) => {
   const newsTitleId = useId();
   const eventsTitleId = useId();
   return (
      <PageLayout>
         <div className="flex items-center justify-between flex-wrap mb-4 gap-2">
            <Typography variant="h2" id={eventsTitleId}>
               Arrangement
            </Typography>

            <Button as={Link} to="new-event">
               <Plus className="mr-1" />
               Nytt Arrangement
            </Button>
         </div>
         <ul className="flex gap-2 flex-wrap mb-2" aria-labelledby={eventsTitleId}>
            {events.map((event) => (
               <li key={event.id} className="bg-orange-100 dark:bg-orange-950 rounded py-2 px-4 shadow-sm flex">
                  <Link to={`/event/${event.id}`} className="w-full text-base flex">
                     <Calendar className="mr-2" />
                     {event.title}
                  </Link>
               </li>
            ))}
         </ul>
         <div className="flex items-center justify-between flex-wrap mb-4 gap-2 pt-8">
            <Typography variant="h2" id={newsTitleId}>
               Nyheter
            </Typography>

            <Button as={Link} to="new" variant="ghost">
               <Plus className="mr-1" />
               Nytt innlegg
            </Button>
         </div>
         <ul aria-labelledby={newsTitleId}>
            {reports.map((report) => {
               return (
                  <li key={report.id}>
                     <NewsItem report={report} loggedInUser={loggedInUser} />
                  </li>
               );
            })}
            {reports.length === 0 && <li>Det finnes ingen nyheter</li>}
         </ul>
         <Outlet />
      </PageLayout>
   );
};
