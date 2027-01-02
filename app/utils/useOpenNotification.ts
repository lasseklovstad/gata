import { useEffect } from "react";
import { useNavigate } from "react-router";

/** When the app is already open, sw.js sends the url of the notification that was tapped */
export const useOpenNotification = () => {
   const navigate = useNavigate();

   useEffect(() => {
      if (!("serviceWorker" in navigator)) return;
      const onMessage = (event: MessageEvent<{ url: string }>) => {
         // Not a full page load, since what is being written in the chat would be lost
         if ("url" in event.data) void navigate(event.data.url);
      };
      navigator.serviceWorker.addEventListener("message", onMessage);
      return () => navigator.serviceWorker.removeEventListener("message", onMessage);
   }, [navigate]);
};
