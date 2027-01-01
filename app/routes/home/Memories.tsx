import { useId } from "react";
import { href, Link } from "react-router";

import { Typography } from "~/components/ui/typography";
import { formatYearsAgo } from "~/utils/date.utils";
import { transformCloudflare } from "~/utils/file.utils";

import type { MemberHomeData } from "./route";

type Props = Pick<MemberHomeData, "memories" | "today">;

export const Memories = ({ memories, today }: Props) => {
   const titleId = useId();
   if (memories.length === 0) return null;
   return (
      <section className="space-y-4">
         <Typography variant="h2" id={titleId}>
            På denne dagen
         </Typography>
         <ul aria-labelledby={titleId} className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {memories.map((memory) => (
               <li key={memory.id}>
                  <Link
                     to={href("/event/:eventId/images", { eventId: memory.id.toString() })}
                     className="block h-full rounded-xl border overflow-hidden shadow-xs hover:bg-accent"
                  >
                     <img
                        src={transformCloudflare(memory.coverUrl, 800)}
                        alt=""
                        loading="lazy"
                        className="h-40 w-full object-cover"
                     />
                     <div className="p-4">
                        <Typography variant="h5" as="h3" className="wrap-break-word">
                           {memory.title}
                        </Typography>
                        <Typography variant="mutedText">{formatYearsAgo(memory.startDate, today)}</Typography>
                     </div>
                  </Link>
               </li>
            ))}
         </ul>
      </section>
   );
};
