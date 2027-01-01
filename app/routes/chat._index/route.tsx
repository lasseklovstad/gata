import { captureException } from "@sentry/react-router";
import { Bell, BellOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { z } from "zod";
import { zfd } from "zod-form-data";

import { notifyChatLike, notifyNewChatMessage } from "~/.server/data-layer/chat";
import {
   getChatLimitToInclude,
   getChatMessageAuthorId,
   getChatMessages,
   getChatReaders,
   getNumberOfChatMessages,
   insertChatMessage,
   markChatAsRead,
   type ChatMessage,
} from "~/.server/db/chat";
import { deleteMessageLike, insertMessageLike } from "~/.server/db/gataEvent";
import { getMembersWithSubscription } from "~/.server/db/pushSubscriptions";
import { updateUser } from "~/.server/db/user";
import { CloudImageFullscreen } from "~/components/CloudImageFullscreen";
import { NotificationSwitch } from "~/components/NotificationSwitch";
import { Button } from "~/components/ui/button";
import { Dialog, DialogCloseButton, DialogHeading } from "~/components/ui/dialog";
import { Typography } from "~/components/ui/typography";
import type { RouteHandle } from "~/root";
import { uploadedFileSchema } from "~/routes/event.$eventId.images/uploadFilesAction";
import { getRequiredUser } from "~/utils/auth.server";
import { getDateInNorway } from "~/utils/date.utils";
import { useDialog } from "~/utils/dialogUtils";
import { emitter } from "~/utils/events/emitter.server";
import { useLiveLoader } from "~/utils/events/use-live-loader";
import { badRequest } from "~/utils/responseUtils";
import { RoleName } from "~/utils/roleUtils";
import { likeMessageSchema, updateSubscribedSchema } from "~/utils/schemas/eventSchema";

import type { Route } from "./+types/route";
import { Composer } from "./Composer";
import { groupMessages } from "./groupMessages";
import { MessageBubble } from "./MessageBubble";
import { getLastReadBy, getReadBy } from "./readReceipts";
import { useMarkAsRead } from "./useMarkAsRead";

const MESSAGES_PER_PAGE = 50;

export const handle: RouteHandle = { isFullHeight: true };

export const meta = () => {
   return [{ title: "Prat - Gata" }];
};

const searchParamsSchema = z.object({
   limit: z.coerce.number().int().positive().catch(MESSAGES_PER_PAGE),
   messageId: z.coerce.number().int().positive().optional().catch(undefined),
});

export const loader = async ({ request }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   const searchParams = searchParamsSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
   // A notification or a quote can point to an old message
   const limit = Math.max(
      searchParams.limit,
      searchParams.messageId ? await getChatLimitToInclude(searchParams.messageId) : 0
   );
   const [messages, numberOfMessages, usersWithSubscription, readers] = await Promise.all([
      getChatMessages(limit),
      getNumberOfChatMessages(),
      getMembersWithSubscription(loggedInUser.id),
      getChatReaders(loggedInUser.id),
   ]);
   return {
      messages,
      nextLimit: numberOfMessages > limit ? limit + MESSAGES_PER_PAGE : undefined,
      usersWithSubscription,
      readers,
      loggedInUser,
      today: getDateInNorway(new Date()),
   };
};

const newMessageSchema = zfd.formData({
   message: zfd.text(z.string().trim().default("")),
   replyToId: zfd.text(z.coerce.number().optional()),
   files: zfd.repeatable(z.array(uploadedFileSchema)),
});

const markAsReadSchema = zfd.formData({ messageId: zfd.text(z.coerce.number().int()) });

const requireChatMessage = async (messageId: number) => {
   const authorId = await getChatMessageAuthorId(messageId);
   if (!authorId) {
      throw badRequest("Meldingen finnes ikke i praten");
   }
   return authorId;
};

export const action = async ({ request }: Route.ActionArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   const formData = await request.formData();
   const intent = formData.get("intent");

   // Before the notifications are sent, so those who have the page open don't have to wait for them
   const updateOpenPages = () => emitter.emit("chat");

   if (intent === "createMessage") {
      const { message, replyToId, files } = newMessageSchema.parse(formData);
      if (!message && files.length === 0) {
         throw badRequest("Meldingen kan ikke være tom");
      }
      const replyToUserId = replyToId === undefined ? undefined : await requireChatMessage(replyToId);
      const id = insertChatMessage({
         userId: loggedInUser.id,
         message,
         replyToId,
         images: files.map((file) => ({
            cloudId: file.id,
            cloudUrl: file.url,
            width: file.width ?? 0,
            height: file.height ?? 0,
            type: file.type,
         })),
      });
      updateOpenPages();
      await notifyNewChatMessage(loggedInUser, { id, message, numberOfImages: files.length, replyToUserId });
      return { ok: true };
   }
   if (intent === "likeMessage") {
      const { messageId, type } = likeMessageSchema.parse(formData);
      const authorId = await requireChatMessage(messageId);
      if (request.method === "POST") {
         await insertMessageLike(loggedInUser.id, messageId, type);
         updateOpenPages();
         await notifyChatLike(loggedInUser, authorId, messageId, type);
      } else {
         await deleteMessageLike(loggedInUser.id, messageId);
         updateOpenPages();
      }
      return { ok: true };
   }
   if (intent === "markAsRead") {
      const { messageId } = markAsReadSchema.parse(formData);
      await requireChatMessage(messageId);
      if (await markChatAsRead(loggedInUser.id, messageId)) {
         updateOpenPages();
      }
      return { ok: true };
   }
   if (intent === "updateSubscribed") {
      const { subscribed } = updateSubscribedSchema.parse(formData);
      await updateUser(loggedInUser.id, { chatUnsubscribed: !subscribed });
      return { ok: true };
   }
   throw badRequest("Ugyldig intent");
};

export default function Chat({
   loaderData: { messages, nextLimit, usersWithSubscription, readers, loggedInUser, today },
}: Route.ComponentProps) {
   useLiveLoader();
   const scrollRef = useRef<HTMLDivElement>(null);
   const notificationDialog = useDialog({ defaultOpen: false });
   const [replyTo, setReplyTo] = useState<ChatMessage>();
   const [selectedMessageId, setSelectedMessageId] = useState<number>();
   const [fullscreenId, setFullscreenId] = useState<string>();

   const focusMessageId = useSearchParams()[0].get("messageId");
   const { key } = useLocation();
   useEffect(
      function showMessageFromNotificationOrQuote() {
         if (focusMessageId) {
            document.getElementById(`message-${focusMessageId}`)?.scrollIntoView({ block: "center" });
         }
      },
      [focusMessageId, key]
   );

   const newest = messages.at(-1);
   useMarkAsRead(newest?.id, loggedInUser.chatLastReadMessageId);
   const isNewestMine = newest?.userId === loggedInUser.id;
   const isFirstRender = useRef(true);
   useEffect(
      function showMyNewMessage() {
         if (isNewestMine && !isFirstRender.current) {
            // The list is reversed, so 0 is the bottom
            scrollRef.current?.scrollTo({ top: 0 });
         }
         isFirstRender.current = false;
      },
      [newest?.id, isNewestMine]
   );

   const images = messages.flatMap((message) => message.images);
   const fullscreenIndex = images.findIndex((image) => image.cloudId === fullscreenId);
   const showImage = (index: number) => setFullscreenId(images.at(index % images.length)?.cloudId);

   return (
      <div className="flex h-full flex-col md:border-x">
         <div className="flex items-center justify-between border-b px-4 py-2">
            <div>
               <Typography variant="h1" className="text-xl md:text-xl lg:text-xl">
                  Prat
               </Typography>
               <Typography variant="mutedText">Bare for medlemmer</Typography>
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={notificationDialog.open}>
               {loggedInUser.chatUnsubscribed ? <BellOff /> : <Bell />}
               <span className="sr-only">Innstillinger for notifikasjoner</span>
            </Button>
            <Dialog ref={notificationDialog.dialogRef}>
               <DialogHeading>Notifikasjoner</DialogHeading>
               <DialogCloseButton onClose={notificationDialog.close} />
               <NotificationSwitch
                  isSubscribed={!loggedInUser.chatUnsubscribed}
                  showWithoutPush
                  label="Notifikasjoner fra praten"
                  description="Gjelder bare praten, ikke arrangementer. Du får fortsatt beskjed når noen tagger deg, selv om du skrur av."
               />
            </Dialog>
         </div>

         {/* Reversed, so it starts at the bottom and stays there when messages are added and images load */}
         <div
            ref={scrollRef}
            className="flex min-h-0 grow flex-col-reverse overflow-y-auto overflow-x-hidden overscroll-contain px-2 md:px-4"
            data-no-pull-to-refresh
         >
            <div className="py-3">
               {nextLimit ? (
                  <div className="text-center">
                     <Button variant="ghost" size="sm" as={Link} to={`?limit=${nextLimit}`} replace>
                        Vis eldre meldinger
                     </Button>
                  </div>
               ) : null}
               {messages.length === 0 ? (
                  <Typography variant="mutedText" className="text-center">
                     Ingen meldinger enda. Si hei 👋
                  </Typography>
               ) : null}
               <ul aria-label="Meldinger">
                  {groupMessages(messages, today).map((groupedMessage, index) => (
                     <MessageBubble
                        key={groupedMessage.message.id}
                        {...groupedMessage}
                        readBy={getReadBy(groupedMessage.message, readers)}
                        lastReadBy={getLastReadBy(groupedMessage.message, messages.at(index + 1), readers)}
                        isNewest={groupedMessage.message.id === newest?.id}
                        loggedInUser={loggedInUser}
                        isFocused={groupedMessage.message.id.toString() === focusMessageId}
                        isSelected={groupedMessage.message.id === selectedMessageId}
                        onSelect={() =>
                           setSelectedMessageId((id) =>
                              id === groupedMessage.message.id ? undefined : groupedMessage.message.id
                           )
                        }
                        onReply={() => setReplyTo(groupedMessage.message)}
                        onOpenImage={setFullscreenId}
                     />
                  ))}
               </ul>
            </div>
         </div>

         <Composer
            usersWithSubscription={usersWithSubscription}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(undefined)}
            onUploadError={captureException}
         />

         {fullscreenIndex !== -1 ? (
            <CloudImageFullscreen
               cloudImage={{ ...images[fullscreenIndex], likes: [] }}
               onNext={() => showImage(fullscreenIndex + 1)}
               onPrevious={() => showImage(fullscreenIndex - 1)}
               onClose={() => setFullscreenId(undefined)}
               showNextAndPreviousButtons={images.length > 1}
            />
         ) : null}
      </div>
   );
}
