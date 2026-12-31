import type { TouchEvent } from "react";
import { useRef, useState } from "react";

/** How far the finger moves before we know if it's a swipe or a vertical movement */
const DIRECTION_THRESHOLD = 10;
const SWIPE_THRESHOLD = 50;
/** The height of the native video controls, where dragging changes the position in the video */
const VIDEO_CONTROLS_HEIGHT = 80;

type UseSwipeProps = {
   enabled: boolean;
   onSwipeLeft: () => void;
   onSwipeRight: () => void;
};

const isOnVideoControls = (target: EventTarget, y: number) =>
   target instanceof HTMLVideoElement && y > target.getBoundingClientRect().bottom - VIDEO_CONTROLS_HEIGHT;

const isZoomedIn = () => (window.visualViewport?.scale ?? 1) > 1.01;

/** Swiping sideways with one finger. `offset` is how far the finger has moved, so the content can follow it. */
export const useSwipe = ({ enabled, onSwipeLeft, onSwipeRight }: UseSwipeProps) => {
   const start = useRef<{ x: number; y: number; isSwiping: boolean } | null>(null);
   const [offset, setOffset] = useState(0);

   const reset = () => {
      start.current = null;
      setOffset(0);
   };

   return {
      offset,
      swipeHandlers: {
         onTouchStart: (e: TouchEvent) => {
            const touch = e.touches[0];
            // Two fingers zoom, and one finger moves around in an image that is zoomed in
            const isZooming = e.touches.length > 1 || isZoomedIn();
            // A video in the browser's own fullscreen would close if we changed to the next one
            const isUsingVideo = !!document.fullscreenElement || isOnVideoControls(e.target, touch.clientY);
            if (!enabled || isZooming || isUsingVideo) {
               reset();
               return;
            }
            start.current = { x: touch.clientX, y: touch.clientY, isSwiping: false };
         },
         onTouchMove: (e: TouchEvent) => {
            if (!start.current) {
               return;
            }
            const x = e.touches[0].clientX - start.current.x;
            const y = e.touches[0].clientY - start.current.y;
            if (!start.current.isSwiping) {
               if (Math.max(Math.abs(x), Math.abs(y)) < DIRECTION_THRESHOLD) {
                  return;
               }
               if (Math.abs(y) >= Math.abs(x)) {
                  reset();
                  return;
               }
               start.current.isSwiping = true;
            }
            setOffset(x);
         },
         onTouchEnd: (e: TouchEvent) => {
            if (!start.current) {
               return;
            }
            const { isSwiping } = start.current;
            const x = e.changedTouches[0].clientX - start.current.x;
            reset();
            if (!isSwiping || Math.abs(x) < SWIPE_THRESHOLD) {
               return;
            }
            if (x < 0) {
               onSwipeLeft();
            } else {
               onSwipeRight();
            }
         },
         onTouchCancel: reset,
      },
   };
};
