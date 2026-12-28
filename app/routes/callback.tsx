import { captureException } from "@sentry/react-router";
import { redirect, type LoaderFunctionArgs } from "react-router";

import authenticator, { logIn, sessionStorage } from "~/utils/auth.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
   try {
      return await logIn(request, await authenticator.authenticate("auth0", request));
   } catch (error) {
      captureException(error);
      const session = await sessionStorage.getSession(request.headers.get("cookie"));
      const headers = new Headers({ "Set-Cookie": await sessionStorage.destroySession(session) });
      return redirect("/", { headers });
   }
};
