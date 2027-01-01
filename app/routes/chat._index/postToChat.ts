import { href } from "react-router";

/** Not a fetcher, since an error from one replaces the whole page, and with it what the member is writing */
export const postToChat = async (body: FormData, method: "POST" | "DELETE" = "POST") => {
   // Without coverage, or with a VPN in flight mode, the request can hang instead of failing
   const signal = AbortSignal.timeout(10_000);
   const response = await fetch(href("/chat/action"), { method, body, signal });
   // Someone who is logged out is redirected to the login page
   if (!response.ok || response.redirected) {
      throw new Error(`Could not post to the chat: ${response.status}`);
   }
};
