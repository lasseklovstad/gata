import { data } from "react-router";

import { badRequest } from "~/utils/responseUtils";
import { themeSchema } from "~/utils/theme";
import { serializeTheme } from "~/utils/theme.server";

import type { Route } from "./+types/api.theme";

export const action = async ({ request }: Route.ActionArgs) => {
   const theme = themeSchema.safeParse((await request.formData()).get("theme"));
   if (!theme.success) {
      throw badRequest("Invalid theme");
   }
   return data({ ok: true }, { headers: { "Set-Cookie": await serializeTheme(theme.data) } });
};
