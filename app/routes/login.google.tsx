import { redirect } from "react-router";

import { redirectToGoogle } from "~/utils/google.server";

export const loader = () => redirect("/login");

export const action = () => redirectToGoogle();
