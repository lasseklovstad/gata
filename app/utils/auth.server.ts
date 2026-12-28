import { createCookie, createCookieSessionStorage, redirect } from "react-router";
import { Authenticator } from "remix-auth";
import { Auth0Strategy } from "remix-auth-auth0";

import {
   getNumberOfAdmins,
   getOptionalUserFromExternalUserId,
   insertOrUpdateExternalUser,
   insertUser,
} from "~/.server/db/user";
import type { Auth0User } from "~/types/Auth0User";

import { normalizeEmail } from "./emailUtils";
import { RoleName } from "./roleUtils";

type UserPreference = {
   loginPath: string;
};

const userPreferences = createCookie("user_pref", { maxAge: 60 * 60, httpOnly: true, sameSite: "lax", path: "/" });

type SessionData = {
   user: Auth0User;
   /** Missing for Auth0, and for sessions from before the other methods existed */
   loginMethod?: "email" | "google";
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

const authenticator = new Authenticator<Auth0User>();

/**
 * The OpenID Connect claims we read off the Auth0 `/userinfo` endpoint.
 * @see https://auth0.com/docs/get-started/apis/scopes/openid-connect-scopes#standard-claims
 */
type Auth0UserInfo = {
   sub?: string;
   name?: string;
   email?: string;
   picture?: string;
};

// `remix-auth-auth0` hands the verify callback the OAuth2 tokens but does not
// fetch the user profile for us, so we call the `/userinfo` endpoint ourselves
// (this is what the previous custom strategy did under the hood).
const fetchUserProfile = async (accessToken: string): Promise<Auth0User> => {
   const response = await fetch(`https://${process.env.AUTH0_DOMAIN}/userinfo`, {
      headers: { Authorization: `Bearer ${accessToken}` },
   });
   if (!response.ok) {
      throw new Error(`Klarte ikke hente brukerprofil fra Auth0 (status ${response.status})`);
   }
   const data = (await response.json()) as Auth0UserInfo;
   if (!data.sub) {
      throw new Error("Bruker har ikke id!");
   }
   if (!data.email) {
      throw new Error("Bruker har ikke email!");
   }
   return {
      id: data.sub,
      email: data.email,
      name: data.name,
      photo: data.picture,
   };
};

const auth0Strategy = new Auth0Strategy<Auth0User>(
   {
      redirectURI: process.env.AUTH0_CALLBACK,
      clientId: process.env.AUTH0_CLIENT_ID,
      audience: process.env.AUTH0_AUDIENCE,
      clientSecret: process.env.AUTH0_CLIENT_SECRET,
      domain: process.env.AUTH0_DOMAIN,
      scopes: ["openid", "profile", "email"],
   },
   ({ tokens }) => fetchUserProfile(tokens.accessToken())
);

authenticator.use(auth0Strategy);

export default authenticator;

export const getUserSession = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("cookie"));
   return session.get("user");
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
   method?: SessionData["loginMethod"];
   hasTypedCode?: boolean;
   shouldChoosePassword?: boolean;
};

export const logIn = async (
   request: Request,
   user: Auth0User,
   { method, hasTypedCode, shouldChoosePassword }: LogInOptions = {}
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
   session.set("loginMethod", method);
   session.set("verifiedEmail", hasTypedCode ? { email: user.email, verifiedAt: Date.now() } : undefined);
   const headers = new Headers({ "Set-Cookie": await sessionStorage.commitSession(session) });
   return shouldChoosePassword ? redirect("/login/password", { headers }) : redirectToLoginPath(request, headers);
};

const VERIFIED_EMAIL_MINUTES = 15;

/** @returns the email the person can choose a password for, if they recently typed a code sent to it */
export const getRecentlyVerifiedEmail = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   const verified = session.get("verifiedEmail");
   const isRecent = verified && Date.now() - verified.verifiedAt < VERIFIED_EMAIL_MINUTES * 60 * 1000;
   return isRecent ? normalizeEmail(verified.email) : undefined;
};

export const finishChoosingPassword = async (request: Request) => {
   const session = await sessionStorage.getSession(request.headers.get("Cookie"));
   session.unset("verifiedEmail");
   return redirectToLoginPath(request, new Headers({ "Set-Cookie": await sessionStorage.commitSession(session) }));
};

type PendingCode = { id: string; email: string; shouldChoosePassword: boolean };

const pendingCodeCookie = createCookie("login_code", {
   httpOnly: true,
   sameSite: "lax",
   path: "/",
   secure: process.env.NODE_ENV === "production",
   secrets: [process.env.AUTH0_COOKIE_SECRET],
   maxAge: 60 * 60,
});

export const getPendingCode = async (request: Request) =>
   (await pendingCodeCookie.parse(request.headers.get("Cookie"))) as PendingCode | null;

export const redirectToCodePage = async (pendingCode: PendingCode) =>
   redirect("/login/code", { headers: { "Set-Cookie": await pendingCodeCookie.serialize(pendingCode) } });
