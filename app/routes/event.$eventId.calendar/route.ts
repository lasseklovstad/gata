import { href } from "react-router";
import { z } from "zod";

import { getRequiredVisibleEvent } from "~/.server/db/eventOverview";
import { getRequiredUser } from "~/utils/auth.server";
import { createCalendarFile } from "~/utils/calendarUtils";
import { getAppOrigin } from "~/utils/env.server";

import type { Route } from "./+types/route";

export const loader = async ({ request, params }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request);
   const eventId = z.coerce.number().parse(params.eventId);
   const { id, title, description, startDate, startTime, endDate } = await getRequiredVisibleEvent(
      eventId,
      loggedInUser.id
   );
   if (!startDate) {
      throw new Response("Arrangementet har ingen dato enda", { status: 404 });
   }
   const url = `${getAppOrigin(request)}${href("/event/:eventId", { eventId: id.toString() })}`;
   return new Response(createCalendarFile({ id, title, description, startDate, startTime, endDate }, url, new Date()), {
      headers: {
         "Content-Type": "text/calendar; charset=utf-8",
         "Content-Disposition": `attachment; filename="arrangement-${id}.ics"`,
         // The event can change, and is only for people who are logged in
         "Cache-Control": "private, no-store",
      },
   });
};
