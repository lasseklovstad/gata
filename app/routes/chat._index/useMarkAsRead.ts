import { useEffect } from "react";

import { postToChat } from "./postToChat";

/** Only while the page is visible, so messages that arrive while the app is in the background stay unread */
export const useMarkAsRead = (newestMessageId: number | undefined, lastReadMessageId: number | null) => {
   useEffect(() => {
      if (newestMessageId === undefined || newestMessageId <= (lastReadMessageId ?? 0)) return;
      const markAsRead = () => {
         if (document.hidden) return;
         const formData = new FormData();
         formData.set("intent", "markAsRead");
         formData.set("messageId", String(newestMessageId));
         postToChat(formData).catch(() => {
            // Tried again when they are back online, return to the page or get a new message
         });
      };
      markAsRead();
      document.addEventListener("visibilitychange", markAsRead);
      window.addEventListener("online", markAsRead);
      return () => {
         document.removeEventListener("visibilitychange", markAsRead);
         window.removeEventListener("online", markAsRead);
      };
   }, [newestMessageId, lastReadMessageId]);
};
