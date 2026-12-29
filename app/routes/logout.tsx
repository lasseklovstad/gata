import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";

import { sessionStorage } from "~/utils/auth.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   return redirect("/", { headers: { "Set-Cookie": await sessionStorage.destroySession(session) } });
};
