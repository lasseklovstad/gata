import { useEffect } from "react";
import { useFetcher } from "react-router";

/** Only while the page is visible, so messages that arrive while the app is in the background stay unread */
export const useMarkAsRead = (newestMessageId: number | undefined, lastReadMessageId: number | null) => {
   const { submit } = useFetcher();

   useEffect(() => {
      if (newestMessageId === undefined || newestMessageId <= (lastReadMessageId ?? 0)) return;
      const markAsRead = () => {
         if (document.hidden) return;
         void submit({ intent: "markAsRead", messageId: newestMessageId }, { method: "POST" });
      };
      markAsRead();
      document.addEventListener("visibilitychange", markAsRead);
      return () => document.removeEventListener("visibilitychange", markAsRead);
   }, [newestMessageId, lastReadMessageId, submit]);
};
