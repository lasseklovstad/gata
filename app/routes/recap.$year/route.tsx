import { Calendar, Heart } from "lucide-react";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { href, Link, useFetcher } from "react-router";

import { getCanPublishRecap, getRecapYears, publishRecapAndNotify } from "~/.server/data-layer/yearlyRecap";
import { getRecap } from "~/.server/db/yearlyRecap";
import { AvatarUser } from "~/components/AvatarUser";
import { CloudImageFullscreen } from "~/components/CloudImageFullscreen";
import { useConfirmDialog } from "~/components/ConfirmDialog";
import { PageLayout } from "~/components/PageLayout";
import { TabNavLink } from "~/components/TabNavLink";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { getRequiredUser } from "~/utils/auth.server";
import { formatLongDate, getDateInNorway } from "~/utils/date.utils";
import { transformCloudflare } from "~/utils/file.utils";
import { badRequest } from "~/utils/responseUtils";
import { requireAdminRole, RoleName } from "~/utils/roleUtils";

import type { Route } from "./+types/route";

export const meta = ({ params }: Route.MetaArgs) => [{ title: `Gata ${params.year}` }];

export const loader = async ({ request, params }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   const today = getDateInNorway(new Date());
   const years = await getRecapYears(loggedInUser, today);
   const year = years.find((year) => year.toString() === params.year);
   if (year === undefined) {
      throw new Response("Fant ingen oppsummering for dette året", { status: 404 });
   }
   const [recap, canPublish] = await Promise.all([
      getRecap(year, today),
      getCanPublishRecap(loggedInUser, year, today),
   ]);
   return { year, years, recap, canPublish };
};

export const action = async ({ request, params }: Route.ActionArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   requireAdminRole(loggedInUser);
   const year = Number(params.year);
   if (!(await getCanPublishRecap(loggedInUser, year, getDateInNorway(new Date())))) {
      throw badRequest("Oppsummeringen kan ikke publiseres");
   }
   await publishRecapAndNotify(loggedInUser, year);
   return { ok: true };
};

const formatCount = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`;

const averageFormat = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 1 });

export default function YearlyRecap({ loaderData: { year, years, recap, canPublish } }: Route.ComponentProps) {
   const { events, numberOfPhotos, numberOfMessages, photos, activeMembers } = recap;
   const numberOfAttending = events.reduce((sum, event) => sum + event.numberOfAttending, 0);
   const isEmpty = events.length === 0 && activeMembers.length === 0;

   return (
      <PageLayout className="space-y-10">
         <div className="space-y-4">
            <Typography variant="h1">Gata {year}</Typography>
            <nav aria-label="Velg år">
               <ul className="flex flex-wrap border-b-2">
                  {years.map((year) => (
                     <li key={year}>
                        <TabNavLink to={href("/recap/:year", { year: year.toString() })}>{year}</TabNavLink>
                     </li>
                  ))}
               </ul>
            </nav>
            {canPublish ? <PublishRecap key={year} year={year} /> : null}
         </div>

         {isEmpty ? (
            <Typography>Det skjedde ikke så mye i Gata i {year}.</Typography>
         ) : (
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
               <Stat label="Arrangementer" value={events.length} />
               <Stat
                  label="Påmeldte i snitt"
                  value={events.length > 0 ? averageFormat.format(numberOfAttending / events.length) : 0}
               />
               <Stat label="Bilder" value={numberOfPhotos} />
               <Stat label="Innlegg og svar" value={numberOfMessages} />
            </dl>
         )}

         {photos.length > 0 ? (
            <Section title="Mest likte bilder">
               {(titleId) => <MostLikedPhotos titleId={titleId} photos={photos} />}
            </Section>
         ) : null}

         {activeMembers.length > 0 ? (
            <Section title="Mest aktive medlemmer">
               {(titleId) => (
                  <ol aria-labelledby={titleId} className="rounded-xl border divide-y overflow-hidden">
                     {activeMembers.map((member) => (
                        <li key={member.id}>
                           <Link
                              to={href("/member/:memberId", { memberId: member.id })}
                              className="flex items-center gap-3 p-4 hover:bg-accent"
                           >
                              <AvatarUser className="size-10" user={member} />
                              <div className="min-w-0">
                                 <Typography className="font-medium wrap-break-word">{member.name}</Typography>
                                 <Typography variant="mutedText">
                                    {[
                                       formatCount(member.attended, "arrangement", "arrangementer"),
                                       formatCount(member.posts, "innlegg", "innlegg"),
                                       formatCount(member.replies, "svar", "svar"),
                                    ].join(" · ")}
                                 </Typography>
                              </div>
                           </Link>
                        </li>
                     ))}
                  </ol>
               )}
            </Section>
         ) : null}

         {events.length > 0 ? (
            <Section title="Arrangementer">
               {(titleId) => (
                  <ul aria-labelledby={titleId} className="rounded-xl border divide-y overflow-hidden">
                     {events.map((event) => (
                        <li key={event.id}>
                           <Link
                              to={href("/event/:eventId", { eventId: event.id.toString() })}
                              className="flex items-center gap-3 p-4 hover:bg-accent"
                           >
                              <Calendar className="shrink-0" />
                              <div className="min-w-0 grow">
                                 <Typography className="font-medium wrap-break-word">{event.title}</Typography>
                                 <Typography variant="mutedText" className="first-letter:uppercase">
                                    {formatLongDate(event.startDate)}
                                 </Typography>
                              </div>
                              <Typography variant="mutedText" className="shrink-0">
                                 {formatCount(event.numberOfAttending, "påmeldt", "påmeldte")}
                              </Typography>
                           </Link>
                        </li>
                     ))}
                  </ul>
               )}
            </Section>
         ) : null}
      </PageLayout>
   );
}

type MostLikedPhotosProps = {
   titleId: string;
   photos: Route.ComponentProps["loaderData"]["recap"]["photos"];
};

const MostLikedPhotos = ({ titleId, photos }: MostLikedPhotosProps) => {
   // Not the index, since the order can change when the page is revalidated
   const [selectedCloudId, setSelectedCloudId] = useState<string>();
   const selectedIndex = photos.findIndex((photo) => photo.cloudId === selectedCloudId);
   const selectedPhoto = selectedIndex !== -1 ? photos[selectedIndex] : undefined;
   const move = (step: number) =>
      setSelectedCloudId(photos[(selectedIndex + step + photos.length) % photos.length].cloudId);

   return (
      <>
         <ul aria-labelledby={titleId} className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {photos.map((photo) => (
               <li key={photo.cloudId}>
                  <button
                     type="button"
                     onClick={() => setSelectedCloudId(photo.cloudId)}
                     className="flex flex-col size-full text-left rounded-xl border overflow-hidden shadow-xs hover:bg-accent"
                  >
                     <img
                        src={transformCloudflare(photo.cloudUrl, 800)}
                        alt=""
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                     />
                     <span className="block p-3">
                        <Typography as="span" className="block wrap-break-word">
                           {photo.eventTitle}
                        </Typography>
                        <Typography as="span" variant="mutedText" className="flex items-center gap-1">
                           <Heart className="size-4" />
                           {formatCount(photo.numberOfLikes, "reaksjon", "reaksjoner")}
                        </Typography>
                     </span>
                     <span className="sr-only">Se bilde i fullskjerm</span>
                  </button>
               </li>
            ))}
         </ul>
         {selectedPhoto ? (
            <CloudImageFullscreen
               cloudImage={selectedPhoto}
               onNext={() => move(1)}
               onPrevious={() => move(-1)}
               onClose={() => setSelectedCloudId(undefined)}
               showNextAndPreviousButtons={photos.length > 1}
            />
         ) : null}
      </>
   );
};

const PublishRecap = ({ year }: { year: number }) => {
   const fetcher = useFetcher<typeof action>();
   const { openConfirmDialog, ConfirmDialogComponent } = useConfirmDialog({
      text: `Alle medlemmer får varsel om at Gata ${year} er klar.`,
      onConfirm: () => fetcher.submit(null, { method: "POST" }),
   });
   return (
      <div className="space-y-2">
         <Typography variant="mutedText">Medlemmene har ikke fått varsel om denne oppsummeringen enda.</Typography>
         <Button type="button" onClick={openConfirmDialog} isLoading={fetcher.state !== "idle"}>
            Publiser og varsle
         </Button>
         {ConfirmDialogComponent}
      </div>
   );
};

const Stat = ({ label, value }: { label: string; value: ReactNode }) => (
   <div className="flex flex-col-reverse justify-end rounded-xl border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-3xl font-semibold">{value}</dd>
   </div>
);

type SectionProps = {
   title: string;
   children: (titleId: string) => ReactNode;
};

const Section = ({ title, children }: SectionProps) => {
   const titleId = useId();
   return (
      <section className="space-y-4">
         <Typography variant="h2" id={titleId}>
            {title}
         </Typography>
         {children(titleId)}
      </section>
   );
};
