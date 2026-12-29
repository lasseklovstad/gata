import type { LoaderFunctionArgs } from "react-router";

import { logOut } from "~/utils/auth.server";

export const loader = ({ request }: LoaderFunctionArgs) => logOut(request);
