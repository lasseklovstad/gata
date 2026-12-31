import { href, redirect } from "react-router";

import { getRecapYears } from "~/.server/data-layer/yearlyRecap";
import { getRequiredUser } from "~/utils/auth.server";
import { getDateInNorway } from "~/utils/date.utils";
import { RoleName } from "~/utils/roleUtils";

import type { Route } from "./+types/recap._index";

export const loader = async ({ request }: Route.LoaderArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   const [newestYear] = await getRecapYears(loggedInUser, getDateInNorway(new Date()));
   return redirect(href("/recap/:year", { year: newestYear.toString() }));
};
