import type { ActionFunctionArgs } from "react-router";

import { insertPushSubscription, turnOffPushSubscription } from "~/.server/db/pushSubscriptions";
import { getRequiredUser } from "~/utils/auth.server";
import { badRequest } from "~/utils/responseUtils";

export const action = async ({ request }: ActionFunctionArgs) => {
   const loggedInUser = await getRequiredUser(request);
   const subscription = (await request.json()) as PushSubscriptionJSON;
   if (!subscription.endpoint) {
      return badRequest("Endpoint url required in subscription");
   }
   if (request.method === "POST") {
      await insertPushSubscription(loggedInUser.id, subscription.endpoint, subscription);
      return { ok: true };
   }
   if (request.method === "DELETE") {
      turnOffPushSubscription(loggedInUser.id, subscription.endpoint);
      return { ok: true };
   }
   return badRequest("Method not allowed");
};
