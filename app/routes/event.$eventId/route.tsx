import { CalendarPlus } from "lucide-react";
import { useId } from "react";
import { href, Link, Outlet, redirect } from "react-router";
import { z } from "zod";
import { zfd } from "zod-form-data";

import { updateEventAndNotify, updateParticipatingAndNotify } from "~/.server/data-layer/gataEvent";
import { getRequiredVisibleEvent } from "~/.server/db/eventOverview";
import {
   deleteEvent,
   deleteImageLike,
   getEvent,
   getEventCoverImageByHearts,
   getEventParticipants,
   getNumberOfImages,
   insertImageLike,
   updateIsUserUnsubscribed,
   updateOrganizers,
} from "~/.server/db/gataEvent";
import { getUsers } from "~/.server/db/user";
import { PageLayout } from "~/components/PageLayout";
import { TabNavLink } from "~/components/TabNavLink";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { getRequiredUser } from "~/utils/auth.server";
import { formatLongDate } from "~/utils/date.utils";
import { getAppOrigin } from "~/utils/env.server";
import { transformCloudflare } from "~/utils/file.utils";
import { isUserOrganizer } from "~/utils/gataEventUtils";
import { badRequest } from "~/utils/responseUtils";
import { transformErrorResponse } from "~/utils/validateUtils";

import type { Route } from "./+types/route";
import { Attending } from "./Attending";
import { EventMenu } from "./EventMenu";
import { EventOrganizers } from "./EventOrganizers";
import { eventSchema, likeImageSchema, maxReasonLength } from "../../utils/schemas/eventSchema";

export const meta = ({ data }: Route.MetaArgs) => {
   return [{ title: `${data.event.title} - Gata` }];
};

export const loader = async ({ request, params }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request);
   const eventId = z.coerce.number().parse(params.eventId);
   const event = await getRequiredVisibleEvent(eventId, loggedInUser.id);
   const [users, numberOfImages, eventParticipants, coverImage] = await Promise.all([
      getUsers(),
      getNumberOfImages(eventId),
      getEventParticipants(eventId),
      getEventCoverImageByHearts(eventId),
   ]);
   return { event, loggedInUser, users, numberOfImages, eventParticipants, coverImage };
};

const organizersUpdateSchema = zfd.formData({
   organizers: zfd.repeatable(z.array(z.string())),
});

const updateParticipatingSchema = zfd.formData({
   status: zfd.text(z.enum(["going", "notGoing"])),
   reason: zfd.text(z.string().trim().max(maxReasonLength).optional()),
});

const updateSubscribedSchema = zfd.formData({
   subscribed: zfd.checkbox(),
});

export const action = async ({ request, params }: Route.ActionArgs) => {
   const eventId = z.coerce.number().parse(params.eventId);
   const loggedInUser = await getRequiredUser(request);
   const formData = await request.formData();
   const intent = formData.get("intent") as string;
   const event = await getEvent(eventId);
   if (intent === "updateParticipating") {
      const { status, reason } = updateParticipatingSchema.parse(formData);
      await updateParticipatingAndNotify(loggedInUser, eventId, status, reason);
      return { ok: true };
   }

   if (intent === "updateSubscribed") {
      const { subscribed } = updateSubscribedSchema.parse(formData);
      await updateIsUserUnsubscribed(eventId, loggedInUser.id, !subscribed);
      return { ok: true };
   }

   if (intent === "likeImage") {
      const { cloudId, type } = likeImageSchema.parse(formData);
      if (request.method === "POST") {
         await insertImageLike(loggedInUser.id, cloudId, type);
      } else {
         await deleteImageLike(loggedInUser.id, cloudId);
      }
      return { ok: true };
   }

   if (!isUserOrganizer(event, loggedInUser)) {
      throw badRequest("Du har ikke tilgang til å endre denne ressursen");
   }

   if (intent === "deleteEvent") {
      await deleteEvent(eventId);
      return redirect("/home");
   }

   if (intent === "updateEvent") {
      const updateEventForm = eventSchema.safeParse(formData);
      if (!updateEventForm.success) {
         return transformErrorResponse(updateEventForm.error);
      }
      // Notify all members when visibility is changed to everyone
      const shouldNotifyNewEvent = event.visibility !== "everyone" && updateEventForm.data.visibility === "everyone";
      await updateEventAndNotify(
         loggedInUser,
         eventId,
         updateEventForm.data,
         shouldNotifyNewEvent,
         getAppOrigin(request)
      );
      return { ok: true };
   }
   if (intent === "updateOrganizers") {
      const { organizers } = organizersUpdateSchema.parse(formData);
      if (organizers.length === 0) {
         throw badRequest("Det må være en arrangør");
      }
      if (!organizers.includes(loggedInUser.id)) {
         throw badRequest("Du kan ikke fjerne deg selv");
      }
      await updateOrganizers(eventId, organizers);
      return { ok: true };
   }

   throw badRequest("Intent not found " + intent);
};

export default function EventPage({
   loaderData: { event, loggedInUser, users, numberOfImages, eventParticipants, coverImage },
}: Route.ComponentProps) {
   const descriptionTitleId = useId();
   const organizers = users.filter((user) => event.organizers.find((organizer) => organizer.userId === user.id));
   const coverBackgroundImage = coverImage ? `url(${transformCloudflare(coverImage.cloudUrl, 1600)})` : null;

   const isOrganizer = isUserOrganizer(event, loggedInUser);

   return (
      <PageLayout>
         <section className="relative mb-4 min-h-56 overflow-hidden rounded-xl border md:min-h-72">
            {coverBackgroundImage ? (
               <>
                  <div
                     className="absolute inset-0 bg-cover bg-center"
                     style={{ backgroundImage: coverBackgroundImage }}
                     aria-hidden
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-black/65 via-black/30 to-black/45" aria-hidden />
               </>
            ) : (
               <div
                  className="absolute inset-0 bg-linear-to-br from-slate-700 via-slate-600 to-slate-800"
                  aria-hidden
               />
            )}

            <div className="relative z-10 flex min-h-56 flex-col justify-between gap-4 p-4 text-white md:min-h-72 md:p-6">
               <div className="flex items-start justify-between">
                  <Typography variant="h1" className="text-white drop-shadow-xs">
                     {event.title}
                  </Typography>
                  {isOrganizer ? <EventMenu event={event} numberOfImages={numberOfImages} /> : null}
               </div>
               {coverImage ? null : (
                  <Typography variant="mutedText" className="text-white/80">
                     Bildet med flest ❤️ under Media blir forsidebilde
                  </Typography>
               )}
            </div>
         </section>

         {isOrganizer ? <EventOrganizers users={users} organizers={organizers} /> : null}

         <div className="space-y-4">
            {organizers.length ? (
               <Typography variant="mutedText">Arrangører: {organizers.map((user) => user.name).join(", ")}</Typography>
            ) : null}

            <section className="bg-muted rounded p-2 border" aria-labelledby={descriptionTitleId}>
               <Typography variant="h4" as="h2" id={descriptionTitleId}>
                  Beskrivelse
               </Typography>
               <Typography className="mb-2 whitespace-pre-wrap">
                  {event.description || "Ingen beskrivelse fra arrangør"}
               </Typography>
               {event.startDate ? (
                  <Typography>
                     Startdato: <span className="font-semibold">{formatLongDate(event.startDate)}</span>
                  </Typography>
               ) : null}
               {event.endDate ? (
                  <Typography>
                     Sluttdato: <span className="font-semibold">{formatLongDate(event.endDate)}</span>
                  </Typography>
               ) : null}
               {event.startTime ? (
                  <Typography>
                     Tidspunkt: <span className="font-semibold">{event.startTime}</span>
                  </Typography>
               ) : null}
               {event.startDate ? (
                  <Button
                     as={Link}
                     to={href("/event/:eventId/calendar", { eventId: event.id.toString() })}
                     reloadDocument
                     variant="outline"
                     className="mt-2 gap-2"
                  >
                     <CalendarPlus />
                     Legg til i kalender
                  </Button>
               ) : null}
            </section>
            <Attending eventParticipants={eventParticipants} loggedInUser={loggedInUser} />
         </div>
         <nav className="border-b-2 mt-6">
            <ul className="flex">
               <li>
                  <TabNavLink to="">Aktivitet</TabNavLink>
               </li>
               <li>
                  <TabNavLink to="polls">Avstemninger</TabNavLink>
               </li>
               <li>
                  <TabNavLink to="images">Media ({numberOfImages})</TabNavLink>
               </li>
            </ul>
         </nav>
         <div className="my-4">
            <Outlet />
         </div>
      </PageLayout>
   );
}
