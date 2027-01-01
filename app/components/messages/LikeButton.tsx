import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { ThumbsUp } from "lucide-react";
import type { ReactNode } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { cn } from "~/utils";

import { LikeIconMapping } from "./LikeIconMapping";

type Props = {
   targetId: number | string;
   targetIdKey: "messageId" | "cloudId";
   intent: "likeMessage" | "likeImage";
   likes: { type: string; userId: string }[];
   loggedInUserId: string;
   size: "normal" | "small";
   className?: string;
   actionPath?: string;
   inline?: boolean;
   icon?: ReactNode;
   /** Used instead of a fetcher when an error must not replace the whole page */
   onSubmit?: (body: FormData, method: "POST" | "DELETE") => void;
   /** Used together with `onSubmit` */
   isSubmitting?: boolean;
};

export const LikeButton = ({
   targetId,
   targetIdKey,
   intent,
   loggedInUserId,
   likes,
   size,
   className,
   actionPath,
   inline = false,
   icon,
   onSubmit,
   isSubmitting = false,
}: Props) => {
   const fetcher = useFetcher();
   // Not undefined, since the toggle group then remembers the last clicked type itself
   const selectedLikeType = likes.find((like) => like.userId === loggedInUserId)?.type ?? "";

   const submitLike = (type: string) => {
      const method = type ? "POST" : "DELETE";
      const body = new FormData();
      body.set("type", type || "thumbsUp");
      body.set("intent", intent);
      body.set(targetIdKey, String(targetId));
      if (onSubmit) {
         onSubmit(body, method);
      } else {
         void fetcher.submit(body, { method, action: actionPath });
      }
   };

   const reactionTypes = ["thumbsUp", "thumbsDown", "heart", "party", "cry", "angry", "haha"] as const;

   if (inline) {
      return (
         <ToggleGroup
            variant="default"
            type="single"
            aria-label="Velg type"
            value={selectedLikeType}
            onValueChange={submitLike}
            className={cn(className)}
            size={"sm"}
         >
            {reactionTypes.map((type) => {
               const Icon = LikeIconMapping[type];
               return (
                  <ToggleGroupItem key={type} value={type} className="text-lg">
                     {Icon}
                  </ToggleGroupItem>
               );
            })}
         </ToggleGroup>
      );
   }

   return (
      <>
         <Popover className={cn("relative", className)}>
            <PopoverButton
               as={Button}
               variant={size === "normal" ? "outline-solid" : "ghost"}
               size={size === "normal" ? "sm" : "icon"}
               className="flex gap-1"
               isLoading={isSubmitting || fetcher.state !== "idle"}
            >
               {icon ?? <ThumbsUp className={size === "normal" ? "size-6" : "size-4"} />}
               <span className={size === "normal" ? "" : "sr-only"}>Liker</span>
            </PopoverButton>
            <PopoverPanel
               anchor="top"
               className="flex gap-2 p-2 bg-popover rounded shadow-lg border [--anchor-gap:8px]"
            >
               {({ close }) => (
                  <ToggleGroup
                     variant="default"
                     type="single"
                     aria-label="Velg type"
                     value={selectedLikeType}
                     onValueChange={(type) => {
                        submitLike(type);
                        close();
                     }}
                  >
                     {reactionTypes.map((type) => {
                        const Icon = LikeIconMapping[type];
                        return (
                           <ToggleGroupItem key={type} value={type} className="text-xl">
                              {Icon}
                           </ToggleGroupItem>
                        );
                     })}
                  </ToggleGroup>
               )}
            </PopoverPanel>
         </Popover>
      </>
   );
};
