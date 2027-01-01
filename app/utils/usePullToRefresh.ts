import PullToRefresh from "pulltorefreshjs";
import { useEffect } from "react";

/** For example a long text in a textarea, where dragging down scrolls the text */
const isInScrolledElement = (target: Element) => {
   for (let element: Element | null = target; element && element !== document.body; element = element.parentElement) {
      if (element.scrollTop > 0) {
         return true;
      }
   }
   return false;
};

/** The installed app has no browser buttons, so there you pull down from the top to load the page again */
export const usePullToRefresh = () => {
   useEffect(() => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches;
      if (!standalone) {
         return; // not standalone; no pull to refresh needed
      }

      let canPull = true;
      const onTouchStart = ({ target }: TouchEvent) => {
         // Dragging in a dialog, a map or the chat swipes between images, moves the map or scrolls to older messages
         canPull =
            target instanceof Element &&
            !target.closest("dialog, .maplibregl-map, [data-no-pull-to-refresh]") &&
            !isInScrolledElement(target);
      };
      window.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });

      PullToRefresh.init({
         mainElement: "body",
         instructionsRefreshing: "Laster inn siden på nytt",
         instructionsReleaseToRefresh: "Slipp for å laste inn på nytt",
         instructionsPullToRefresh: "Dra for å laste inn på nytt",
         // iPhone has a negative scrollY while the page bounces at the top
         shouldPullToRefresh: () => canPull && window.scrollY <= 0,
         // About 75px is enough to refresh. The default needs about 115px.
         resistanceFunction: (distance) => Math.min(1, distance / 1.5),
         refreshTimeout: 300,
         onRefresh() {
            window.location.reload();
         },
      });
      return () => {
         window.removeEventListener("touchstart", onTouchStart, { capture: true });
         PullToRefresh.destroyAll();
      };
   }, []);
};
