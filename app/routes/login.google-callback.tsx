import { captureException } from "@sentry/react-router";
import { redirect } from "react-router";

import { logIn } from "~/utils/auth.server";
import { getGoogleProfile } from "~/utils/google.server";

import type { Route } from "./+types/login.google-callback";

export const loader = async ({ request }: Route.LoaderArgs) => {
   if (new URL(request.url).searchParams.get("error") === "access_denied") {
      return redirect("/login");
   }
   try {
      return await logIn(request, await getGoogleProfile(request), { method: "google" });
   } catch (error) {
      captureException(error);
      return redirect("/login?error=google");
   }
};
