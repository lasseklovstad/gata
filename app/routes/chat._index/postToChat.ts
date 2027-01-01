import { href } from "react-router";

/** Not a fetcher, since an error from one replaces the whole page, and with it what the member is writing */
export const postToChat = async (body: FormData) => {
   const response = await fetch(href("/chat/action"), { method: "POST", body });
   // Someone who is logged out is redirected to the login page
   if (!response.ok || response.redirected) {
      throw new Error(`Could not post to the chat: ${response.status}`);
   }
};
