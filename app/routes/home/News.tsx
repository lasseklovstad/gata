import { Plus } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";

import type { GataReport } from "db/schema";
import type { User } from "~/.server/db/user";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";

import { NewsItem } from "./NewsItem";

/** Lets the activity feed link to a news item on the page */
export const getNewsItemId = (reportId: string) => `news-${reportId}`;

type NewsProps = {
   reports: Pick<GataReport, "id" | "title" | "content" | "createdBy" | "lastModifiedDate">[];
   loggedInUser: User;
};

export const News = ({ reports, loggedInUser }: NewsProps) => {
   const newsTitleId = useId();
   return (
      <section>
         <div className="flex items-center justify-between flex-wrap mb-4 gap-2">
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
                  <li key={report.id} id={getNewsItemId(report.id)}>
                     <NewsItem report={report} loggedInUser={loggedInUser} />
                  </li>
               );
            })}
            {reports.length === 0 && <li>Det finnes ingen nyheter</li>}
         </ul>
      </section>
   );
};
