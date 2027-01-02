import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { CloudinaryImage } from "db/schema";
import { Button } from "~/components/ui/button";
import { cn } from "~/utils";
import { useDialog } from "~/utils/dialogUtils";
import { getIsVideo, getMediaSizeProps, transformCloudflare } from "~/utils/file.utils";
import { useSwipe } from "~/utils/useSwipe";

import { LikeButton } from "./messages/LikeButton";
import { Likes } from "./messages/Likes";
import { Typography } from "./ui/typography";

type Props = {
   cloudImage: CloudinaryImage & {
      likes: { type: string; userId: string; user: { name: string; picture: string } }[];
   };
   onNext: () => void;
   onPrevious: () => void;
   onClose: () => void;
   showNextAndPreviousButtons: boolean;
   /** Leave out to only show the reactions */
   editReactions?: { eventId: number; loggedInUserId: string };
};

export const CloudImageFullscreen = ({
   cloudImage: { cloudUrl, width, height },
   cloudImage,
   onNext,
   onPrevious,
   onClose,
   showNextAndPreviousButtons,
   editReactions,
}: Props) => {
   const dialog = useDialog({ defaultOpen: true });
   const [loadedCloudId, setLoadedCloudId] = useState<string | null>(null);
   const [failedCloudId, setFailedCloudId] = useState<string | null>(null);
   const [slideInFrom, setSlideInFrom] = useState<"left" | "right" | null>(null);
   const { offset, swipeHandlers } = useSwipe({
      enabled: showNextAndPreviousButtons,
      onSwipeLeft: () => {
         setSlideInFrom("right");
         onNext();
      },
      onSwipeRight: () => {
         setSlideInFrom("left");
         onPrevious();
      },
   });
   const showNext = () => {
      setSlideInFrom(null);
      onNext();
   };
   const showPrevious = () => {
      setSlideInFrom(null);
      onPrevious();
   };
   useEffect(() => {
      // A video that had focus is gone when the next image shows, and the arrow keys only work inside the dialog
      if (document.activeElement === document.body) {
         dialog.dialogRef.current?.focus();
      }
   }, [cloudImage.cloudId]);

   const size = getMediaSizeProps({ width, height });
   const isLoaded = getIsVideo(cloudImage) || loadedCloudId === cloudImage.cloudId;
   const isFailed = failedCloudId === cloudImage.cloudId;

   return (
      <>
         <dialog
            ref={dialog.dialogRef}
            tabIndex={-1}
            data-fullscreen-image
            className="outline-none backdrop:bg-black/80 w-full h-screen flex justify-center items-center fixed top-0 left-0 m-0 p-0 max-w-full max-h-screen overflow-hidden bg-black"
            onClose={onClose}
            {...swipeHandlers}
            onKeyDown={(e) => {
               if (e.key === "ArrowRight") {
                  showNext();
               }
               if (e.key === "ArrowLeft") {
                  showPrevious();
               }
            }}
         >
            <Button
               type="button"
               onClick={dialog.close}
               size="icon"
               variant="secondary"
               className="m-1 fixed right-0 top-0 z-50"
            >
               <X />
               <span className="sr-only">Lukk</span>
            </Button>
            {showNextAndPreviousButtons ? (
               <>
                  <Button
                     type="button"
                     onClick={showPrevious}
                     size="icon"
                     variant="link"
                     className="m-1 fixed left-0 bottom-[45%] z-50"
                  >
                     <ChevronLeft className="size-8" />
                     <span className="sr-only">Forrige bilde</span>
                  </Button>
                  <Button
                     type="button"
                     onClick={showNext}
                     size="icon"
                     variant="link"
                     className="m-1 fixed bottom-[45%] right-0 z-50"
                  >
                     <ChevronRight className="size-8" />
                     <span className="sr-only">Neste bilde</span>
                  </Button>
               </>
            ) : null}
            <Typography
               variant="h2"
               as="div"
               className={cn(
                  "z-50 fixed text-primary flex gap-2 items-center bottom-[45%]",
                  (isLoaded || isFailed) && "hidden"
               )}
            >
               <Loader2 className="animate-spin size-12" />
            </Typography>
            {/* The key makes the video element load the next video */}
            <div
               key={cloudImage.cloudId}
               className={cn(
                  "flex size-full items-center justify-center",
                  offset === 0 && "motion-safe:transition-transform",
                  slideInFrom === "right" && "motion-safe:animate-in slide-in-from-right",
                  slideInFrom === "left" && "motion-safe:animate-in slide-in-from-left"
               )}
               style={{ transform: `translateX(${offset}px)` }}
            >
               {getIsVideo(cloudImage) ? (
                  <video
                     className={cn("max-h-screen object-contain max-w-full", isLoaded ? "opacity-100" : "opacity-30")}
                     controls
                     style={size}
                     loop
                     preload="metadata"
                     playsInline
                  >
                     <source src={cloudUrl + "#t=0.001"} type="video/mp4"></source>
                     <track default kind="captions" />
                  </video>
               ) : (
                  // Stays when it fails, since a swipe that started on it only ends if it's still there
                  <img
                     loading="eager"
                     className={cn(
                        "max-h-screen max-w-full object-contain",
                        isLoaded ? "opacity-100" : "opacity-30",
                        isFailed && "hidden"
                     )}
                     fetchPriority="high"
                     src={transformCloudflare(cloudUrl, 2000)}
                     alt=""
                     {...size}
                     onLoad={() => setLoadedCloudId(cloudImage.cloudId)}
                     onError={() => setFailedCloudId(cloudImage.cloudId)}
                  />
               )}
               {isFailed ? (
                  <Typography role="alert" className="text-white">
                     Kunne ikke vise bildet
                  </Typography>
               ) : null}
            </div>
            {editReactions || cloudImage.likes.length > 0 ? (
               <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-black/40 px-4 py-2 text-white flex flex-col items-center gap-2">
                  <Likes likes={cloudImage.likes} size="normal" />
                  {editReactions ? (
                     <LikeButton
                        targetId={cloudImage.cloudId}
                        targetIdKey="cloudId"
                        intent="likeImage"
                        actionPath={`/event/${editReactions.eventId}`}
                        loggedInUserId={editReactions.loggedInUserId}
                        likes={cloudImage.likes}
                        size="normal"
                        inline
                        className="[&_button]:bg-white/90 [&_button]:text-black"
                     />
                  ) : null}
               </div>
            ) : null}
         </dialog>
      </>
   );
};
