import { createCookie } from "react-router";

import { themeSchema, type Theme } from "./theme";

const themeCookie = createCookie("theme", {
   httpOnly: true,
   sameSite: "lax",
   path: "/",
   secure: process.env.NODE_ENV === "production",
   maxAge: 60 * 60 * 24 * 400, // 400 days
});

export const getTheme = async (request: Request): Promise<Theme> =>
   themeSchema.catch("system").parse(await themeCookie.parse(request.headers.get("Cookie")));

export const serializeTheme = (theme: Theme) => themeCookie.serialize(theme);
