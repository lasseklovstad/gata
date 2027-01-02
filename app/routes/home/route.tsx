import {
   getEventAnswers,
   getEventsWithoutDate,
   getMemories,
   getRecentActivity,
   getUpcomingEvents,
} from "~/.server/db/eventOverview";
import { getReportsWithContent } from "~/.server/db/report";
import type { User } from "~/.server/db/user";
import { getOptionalUserFromExternalUserId } from "~/.server/db/user";
import { PageLayout } from "~/components/PageLayout";
import { Typography } from "~/components/ui/typography";
import { useRootLoader } from "~/root";
import { ReportType } from "~/types/GataReport.type";
import { getUserSession } from "~/utils/auth.server";
import { getDateInNorway } from "~/utils/date.utils";
import { isMember } from "~/utils/roleUtils";

import type { Route } from "./+types/route";
import { MemberHome } from "./MemberHome";

const getMemberHome = async (loggedInUser: User) => {
   const today = getDateInNorway(new Date());
   const [reports, [nextEvent, ...upcomingEvents], eventsWithoutDate, memories, activities] = await Promise.all([
      getReportsWithContent(ReportType.NEWS),
      getUpcomingEvents(loggedInUser.id, today),
      getEventsWithoutDate(loggedInUser.id),
      getMemories(loggedInUser.id, today),
      getRecentActivity(loggedInUser.id),
   ]);
   return {
      today,
      reports,
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      nextEvent: nextEvent ? { ...nextEvent, answers: await getEventAnswers(nextEvent.id) } : undefined,
      upcomingEvents,
      eventsWithoutDate,
      memories,
      activities,
   };
};

export type MemberHomeData = Awaited<ReturnType<typeof getMemberHome>>;

export const loader = async ({ request }: Route.LoaderArgs) => {
   const userSession = await getUserSession(request);
   const loggedInUser = userSession?.id
      ? ((await getOptionalUserFromExternalUserId(userSession.id)) ?? undefined)
      : undefined;
   return { memberHome: loggedInUser && isMember(loggedInUser) ? await getMemberHome(loggedInUser) : undefined };
};

export default function Home({ loaderData: { memberHome } }: Route.ComponentProps) {
   const rootLoaderData = useRootLoader();
   if (rootLoaderData?.sessionUser) {
      if (rootLoaderData.loggedInUser && memberHome) {
         return <MemberHome {...memberHome} loggedInUser={rootLoaderData.loggedInUser} />;
      } else {
         return (
            <PageLayout>
               <Typography variant="h1">Velkommen</Typography>
               <Typography>Du må være medlem for å se nyheter</Typography>
            </PageLayout>
         );
      }
   } else {
      return (
         <PageLayout>
            <Typography variant="h1">Velkommen</Typography>
            <Typography>Logg inn for å se noe</Typography>
         </PageLayout>
      );
   }
}
