import { getRequiredUser } from "~/utils/auth.server";
import { createEventStream } from "~/utils/events/create-event-stream.server";
import { RoleName } from "~/utils/roleUtils";

import type { Route } from "./+types/chat.stream";

export const loader = async ({ request }: Route.LoaderArgs) => {
   await getRequiredUser(request, [RoleName.Member]);
   return createEventStream(request, "chat");
};
