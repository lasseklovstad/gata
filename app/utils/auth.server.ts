import { setUser } from "@sentry/react-router";
import { createCookie, createCookieSessionStorage, redirect } from "react-router";

import { PENDING_CODE_MINUTES } from "~/.server/db/loginCode";
import { getPasswordVersion } from "~/.server/db/password";
import {
   getNumberOfAdmins,
   getOptionalUserFromExternalUserId,
   insertOrUpdateExternalUser,
   insertUser,
} from "~/.server/db/user";
import { rememberBrowser } from "~/.server/services/knownBrowser";
import type { LoginProfile } from "~/types/LoginProfile";

import { normalizeEmail } from "./emailUtils";
import { RoleName } from "./roleUtils";

type UserPreference = {
   loginPath: string;
};

const userPreferences = createCookie("user_pref", { maxAge: 60 * 60, httpOnly: true, sameSite: "lax", path: "/" });

type SessionData = {
   user: LoginProfile;
   /** Missing if the email had no password when the person logged in */
   passwordVersion?: string;
   /** Set when the person typed a code from their email, which lets them choose a password for a while */
   verifiedEmail?: { email: string; verifiedAt: number };
};

export const sessionStorage = createCookieSessionStorage<SessionData>({
   cookie: {
      name: "_remix_session",
      sameSite: "lax",
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      secrets: [process.env.AUTH0_COOKIE_SECRET],
      maxAge: 60 * 60 * 24 * 400, // 400 days
   },
});

/** @returns undefined if someone has chosen a new password for the email after the person logged in */
export const getUserSession = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("cookie"));
   const user = session.get("user");
   const isCurrent = user && session.get("passwordVersion") === (await getPasswordVersion(user.email));
   return isCurrent ? user : undefined;
};

export const getRequiredUser = async (request: Request, requiredRoles?: RoleName[]) => {
   const userSession = await getUserSession(request);
   const url = new URL(request.url);

   const user = userSession?.id ? ((await getOptionalUserFromExternalUserId(userSession.id)) ?? undefined) : undefined;

   if (!user) {
      // Save pathname for when the user comes back
      const headers = {
         "Set-Cookie": await userPreferences.serialize({
            loginPath: url.pathname + url.search,
         } satisfies UserPreference),
      };
      throw redirect("/login", { headers });
   }
   setUser({ id: user.id });

   if (requiredRoles) {
      requiredRoles.forEach((role) => {
         const hasRole = user.roles.some(({ role: { roleName } }) => roleName === role);
         if (!hasRole) {
            throw new Response("Du har ikke tilgang til denne ressursen", { status: 403 });
         }
      });
   }

   return user;
};

const getSessionLoginPath = async (request: Request) => {
   const userPreference = (await userPreferences.parse(request.headers.get("Cookie"))) as UserPreference | null;
   const path = userPreference?.loginPath;
   // Browsers read "//example.com" as another site
   return path && /^\/(?![/\\])/.test(path) ? path : "/home";
};

/** Sends the person back to the page they came from before they had to log in */
const redirectToLoginPath = async (request: Request, headers: Headers) => {
   headers.append("Set-Cookie", await userPreferences.serialize(null, { maxAge: 0 }));
   return redirect(await getSessionLoginPath(request), { headers });
};

type LogInOptions = {
   hasTypedCode?: boolean;
   shouldChoosePassword?: boolean;
};

export const logIn = async (
   request: Request,
   user: LoginProfile,
   { hasTypedCode, shouldChoosePassword }: LogInOptions = {}
) => {
   const [externalUser] = await insertOrUpdateExternalUser(user);
   if (process.env.MAKE_FIRST_USER_ADMIN === "true") {
      const [{ count }] = await getNumberOfAdmins();
      if (count === 0) {
         await insertUser(externalUser.id, RoleName.Admin);
      }
   }
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   session.set("user", user);
   session.set("passwordVersion", await getPasswordVersion(user.email));
   session.set("verifiedEmail", hasTypedCode ? { email: user.email, verifiedAt: Date.now() } : undefined);
   const headers = new Headers({ "Set-Cookie": await sessionStorage.commitSession(session) });
   headers.append("Set-Cookie", await clearPendingCode());
   headers.append("Set-Cookie", await rememberBrowser(request, user.email));
   return shouldChoosePassword ? redirect("/login/password", { headers }) : redirectToLoginPath(request, headers);
};

export const logOut = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   const headers = new Headers({ "Set-Cookie": await sessionStorage.destroySession(session) });
   headers.append("Set-Cookie", await clearPendingCode());
   return redirect("/", { headers });
};

const VERIFIED_EMAIL_MINUTES = 15;

/** @returns the email the person can choose a password for, if they recently typed a code sent to it */
export const getRecentlyVerifiedEmail = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   const verified = session.get("verifiedEmail");
   const isRecent = verified && Date.now() - verified.verifiedAt < VERIFIED_EMAIL_MINUTES * 60 * 1000;
   return isRecent ? normalizeEmail(verified.email) : undefined;
};

export const finishChoosingPassword = async (request: Request, email: string) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   session.unset("verifiedEmail");
   session.set("passwordVersion", await getPasswordVersion(email));
   return redirectToLoginPath(request, new Headers({ "Set-Cookie": await sessionStorage.commitSession(session) }));
};

type PendingCode = { id: string; email: string; shouldChoosePassword: boolean };

const pendingCodeCookie = createCookie("login_code", {
   httpOnly: true,
   sameSite: "lax",
   path: "/",
   secure: process.env.NODE_ENV === "production",
   secrets: [process.env.AUTH0_COOKIE_SECRET],
   maxAge: PENDING_CODE_MINUTES * 60,
});

/** The next person that uses the browser should not see the email */
const clearPendingCode = () => pendingCodeCookie.serialize(null, { maxAge: 0 });

export const getPendingCode = async (request: Request) =>
   (await pendingCodeCookie.parse(request.headers.get("Cookie"))) as PendingCode | null;

export const serializePendingCode = (pendingCode: PendingCode) => pendingCodeCookie.serialize(pendingCode);

export const redirectToCodePage = async (pendingCode: PendingCode) =>
   redirect("/login/code", { headers: { "Set-Cookie": await serializePendingCode(pendingCode) } });
