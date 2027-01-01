import { Play, Reply, SmilePlus } from "lucide-react";
import { useState } from "react";
import { Link, useRevalidator } from "react-router";

import type { ChatMessage, ChatReader } from "~/.server/db/chat";
import type { User } from "~/.server/db/user";
import { AvatarUser } from "~/components/AvatarUser";
import { LikeButton } from "~/components/messages/LikeButton";
import { Likes } from "~/components/messages/Likes";
import { Message } from "~/components/messages/Message";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { cn } from "~/utils";
import { formatDateTime } from "~/utils/date.utils";
import { getIsVideo, transformCloudflare } from "~/utils/file.utils";

import type { GroupedMessage } from "./groupMessages";
import { postToChat } from "./postToChat";
import { getQuote } from "./quote";

type Props = GroupedMessage & {
   /** Everyone who has read it */
   readBy: ChatReader[];
   /** Those who haven't read anything newer */
   lastReadBy: ChatReader[];
   isNewest: boolean;
   loggedInUser: User;
   isFocused: boolean;
   /** Shows the time and the buttons on a phone, where there is no mouse to hover with */
   isSelected: boolean;
   onSelect: () => void;
   onReply: () => void;
   onOpenImage: (cloudId: string) => void;
};

export const MessageBubble = ({
   message,
   timeLabel,
   isFirstInGroup,
   isLastInGroup,
   readBy,
   lastReadBy,
   isNewest,
   loggedInUser,
   isFocused,
   isSelected,
   onSelect,
   onReply,
   onOpenImage,
}: Props) => {
   const isMine = message.userId === loggedInUser.id;
   const { replyTo, images } = message;
   const { revalidate } = useRevalidator();
   const [reactionState, setReactionState] = useState<"idle" | "saving" | "failed">("idle");

   const react = async (body: FormData, method: "POST" | "DELETE") => {
      setReactionState("saving");
      try {
         await postToChat(body, method);
      } catch {
         setReactionState("failed");
         return;
      }
      setReactionState("idle");
      // In case the live connection is down
      await revalidate();
   };

   return (
      <li id={`message-${message.id}`} className={isFirstInGroup ? "mt-4 first:mt-0" : "mt-0.5"}>
         {timeLabel ? (
            <Typography variant="mutedText" className="pb-3 pt-2 text-center text-xs">
               {timeLabel}
            </Typography>
         ) : null}
         <div className={cn("group flex items-end gap-2", isMine && "flex-row-reverse")}>
            {isMine ? null : (
               <div className="w-8 shrink-0">
                  {isLastInGroup ? <AvatarUser className="size-8" user={message.user} /> : null}
               </div>
            )}
            <div className={cn("flex min-w-0 max-w-[75%] flex-col", isMine ? "items-end" : "items-start")}>
               {isFirstInGroup ? (
                  <Typography variant="mutedText" className={cn("px-3 pb-0.5 text-xs", isMine && "sr-only")}>
                     {message.user.name}
                  </Typography>
               ) : null}
               {replyTo ? (
                  <Link
                     to={`?messageId=${replyTo.id}`}
                     replace
                     className="-mb-3 max-w-full rounded-2xl bg-muted dark:bg-muted/50 px-3 pb-4 pt-2 text-sm text-muted-foreground"
                  >
                     <span className="flex items-center gap-1 text-xs font-medium">
                        <Reply className="size-3" /> {replyTo.user.name}
                     </span>
                     <span className="line-clamp-2 wrap-anywhere">
                        {getQuote(replyTo.message, replyTo.numberOfImages)}
                     </span>
                  </Link>
               ) : null}
               {/* The buttons in it do the same with a keyboard */}
               {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
               <div
                  className={cn(
                     "relative flex max-w-full flex-col gap-0.5",
                     isMine ? "items-end" : "items-start",
                     isFocused && "rounded-2xl outline-2 outline-offset-2 outline-primary"
                  )}
                  title={formatDateTime(message.dateTime)}
                  onClick={onSelect}
               >
                  {images.length > 0 ? (
                     <div
                        className={cn("grid gap-0.5 overflow-hidden rounded-2xl", images.length > 1 && "grid-cols-2")}
                     >
                        {images.map((image) => (
                           <ChatImage
                              key={image.cloudId}
                              image={image}
                              isAlone={images.length === 1}
                              onClick={() => onOpenImage(image.cloudId)}
                           />
                        ))}
                     </div>
                  ) : null}
                  {message.message ? (
                     <div
                        className={cn(
                           "max-w-full whitespace-pre-line rounded-[1.25rem] px-3 py-2 wrap-anywhere",
                           isMine
                              ? "bg-primary text-primary-foreground [&_a]:text-inherit [&_span]:text-inherit"
                              : "bg-gray-200 dark:bg-muted",
                           !isFirstInGroup && (isMine ? "rounded-tr-md" : "rounded-tl-md"),
                           !isLastInGroup && (isMine ? "rounded-br-md" : "rounded-bl-md")
                        )}
                     >
                        <Message message={message.message} username={loggedInUser.name} />
                     </div>
                  ) : null}
               </div>
               {message.likes.length > 0 ? (
                  <Likes
                     likes={message.likes}
                     size="small"
                     className="relative z-10 -mt-1.5 mx-2 rounded-full border bg-background px-1.5 shadow-xs"
                  />
               ) : null}
               {isSelected ? (
                  <Typography variant="mutedText" className={cn("px-3 text-xs", isMine && "text-right")}>
                     {formatDateTime(message.dateTime)}
                     {" · "}
                     {readBy.length > 0 ? getReadByText(readBy) : "Ikke lest av andre enda"}
                  </Typography>
               ) : null}
            </div>
            <div
               className={cn(
                  "flex shrink-0 self-center text-muted-foreground transition-opacity",
                  isMine && "flex-row-reverse",
                  !isSelected &&
                     reactionState !== "saving" &&
                     "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100",
                  // Tapping a picture opens it, so without text there is nothing to tap to show the buttons
                  !message.message && "pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
               )}
            >
               <LikeButton
                  targetId={message.id}
                  targetIdKey="messageId"
                  intent="likeMessage"
                  loggedInUserId={loggedInUser.id}
                  likes={message.likes}
                  size="small"
                  icon={<SmilePlus className="size-5" />}
                  onSubmit={(body, method) => void react(body, method)}
                  isSubmitting={reactionState === "saving"}
               />
               <Button type="button" variant="ghost" size="icon" onClick={onReply}>
                  <Reply className="size-5" />
                  <span className="sr-only">Svar</span>
               </Button>
            </div>
         </div>
         {reactionState === "failed" ? (
            <Typography role="alert" className={cn("pt-1 text-xs text-destructive", isMine ? "text-right" : "pl-10")}>
               Kunne ikke lagre reaksjonen. Prøv igjen.
            </Typography>
         ) : null}
         {lastReadBy.length > 0 ? (
            <div
               role="img"
               aria-label={getReadByText(lastReadBy)}
               title={getReadByText(lastReadBy)}
               className="flex flex-wrap justify-end gap-0.5 pt-1"
            >
               {lastReadBy.map((reader) => (
                  <AvatarUser key={reader.id} className="size-4" user={reader} />
               ))}
            </div>
         ) : null}
         {isNewest && isMine && readBy.length === 0 ? (
            <Typography variant="mutedText" className="pt-0.5 text-right text-xs">
               Sendt
            </Typography>
         ) : null}
      </li>
   );
};

const getReadByText = (readers: ChatReader[]) => `Lest av ${readers.map(({ name }) => name).join(", ")}`;

type ChatImageProps = {
   image: ChatMessage["images"][number];
   isAlone: boolean;
   onClick: () => void;
};

const ChatImage = ({ image, isAlone, onClick }: ChatImageProps) => {
   const hasSize = image.width > 0 && image.height > 0;
   return (
      <button
         type="button"
         onClick={(event) => {
            event.stopPropagation();
            onClick();
         }}
         className={cn(
            "relative block bg-muted focus-visible:opacity-80",
            isAlone ? "max-h-80 w-64 max-w-full" : "size-32 md:size-40"
         )}
         // The space is there before the image has loaded, so the messages don't move
         style={isAlone ? { aspectRatio: hasSize ? `${image.width} / ${image.height}` : "1" } : undefined}
      >
         {getIsVideo(image) ? (
            <>
               <video className="size-full object-cover" muted playsInline preload="metadata">
                  {/* iPhone only shows the first frame when the time is in the address */}
                  <source src={`${image.cloudUrl}#t=0.001`} type="video/mp4" />
                  <track default kind="captions" />
               </video>
               <Play className="absolute inset-0 m-auto size-10 rounded-full bg-black/50 p-2 text-white" />
            </>
         ) : (
            <img
               loading="lazy"
               className="size-full object-cover"
               src={transformCloudflare(image.cloudUrl, 640)}
               alt=""
            />
         )}
         <span className="sr-only">Se bilde i fullskjerm</span>
      </button>
   );
};
