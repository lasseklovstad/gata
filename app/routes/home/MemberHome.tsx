import { Outlet } from "react-router";

import type { User } from "~/.server/db/user";
import { PageLayout } from "~/components/PageLayout";

import { ActivityFeed } from "./ActivityFeed";
import { Events } from "./Events";
import { Memories } from "./Memories";
import { News } from "./News";
import type { MemberHomeData } from "./route";

type Props = MemberHomeData & { loggedInUser: User };

export const MemberHome = ({ reports, memories, activities, loggedInUser, ...events }: Props) => {
   return (
      <PageLayout className="space-y-10">
         <Events {...events} loggedInUser={loggedInUser} />
         <Memories memories={memories} today={events.today} />
         <ActivityFeed activities={activities} />
         <News reports={reports} loggedInUser={loggedInUser} />
         <Outlet />
      </PageLayout>
   );
};
