import { useEffect, useRef } from "react";
import { useRevalidator } from "react-router";

// "focus" and "visibilitychange" often fire together when the user comes back to the app.
// Only refetch once for both.
const MIN_MS_BETWEEN_REVALIDATIONS = 2000;

export function useRevalidateOnFocus() {
   const { revalidate, state } = useRevalidator();
   const lastRevalidation = useRef(0);

   useEffect(
      function revalidateWhenComingBack() {
         function revalidateOnce() {
            const now = Date.now();
            if (now - lastRevalidation.current < MIN_MS_BETWEEN_REVALIDATIONS) return;
            lastRevalidation.current = now;
            void revalidate();
         }

         function onVisibilityChange() {
            // Only revalidate when coming back. Fetching while the page is being hidden
            // makes iOS kill the request, which shows up as "TypeError: Load failed".
            if (document.hidden) return;
            revalidateOnce();
         }

         window.addEventListener("focus", revalidateOnce);
         document.addEventListener("visibilitychange", onVisibilityChange);
         return () => {
            window.removeEventListener("focus", revalidateOnce);
            document.removeEventListener("visibilitychange", onVisibilityChange);
         };
      },
      [revalidate]
   );

   return { revalidate, state };
}
