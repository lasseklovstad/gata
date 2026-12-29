import { redirect } from "react-router";

import { getUserSession } from "~/utils/auth.server";

import type { Route } from "./+types/_index";

export const loader = async ({ request }: Route.LoaderArgs) => {
   return redirect((await getUserSession(request)) ? "/home" : "/login");
};
