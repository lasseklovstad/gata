import { createHash, randomBytes } from "node:crypto";

import { createCookie, redirect } from "react-router";
import { z } from "zod";

import type { Auth0User } from "~/types/Auth0User";

const googleLoginCookie = createCookie("google_login", {
   httpOnly: true,
   sameSite: "lax",
   path: "/",
   secure: process.env.NODE_ENV === "production",
   secrets: [process.env.AUTH0_COOKIE_SECRET],
   maxAge: 60 * 10,
});

const claimsSchema = z.object({
   sub: z.string().min(1),
   email: z.string().email(),
   email_verified: z.literal(true),
   name: z.string().optional(),
   picture: z.string().optional(),
});

const getConfig = () => {
   const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK } = process.env;
   if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_CALLBACK) {
      return undefined;
   }
   return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, callback: GOOGLE_CALLBACK };
};

const fetchClaims = async (config: NonNullable<ReturnType<typeof getConfig>>, code: string, codeVerifier: string) => {
   const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
         grant_type: "authorization_code",
         client_id: config.clientId,
         client_secret: config.clientSecret,
         redirect_uri: config.callback,
         code,
         code_verifier: codeVerifier,
      }),
   });
   if (!response.ok) {
      throw new Error(`Klarte ikke logge inn med Google (status ${response.status})`);
   }
   const { id_token: idToken } = z.object({ id_token: z.string() }).parse(await response.json());
   // The token comes straight from Google over HTTPS, so its signature doesn't need to be checked
   const payload = Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString();
   return claimsSchema.parse(JSON.parse(payload));
};

export const isGoogleLoginEnabled = () => getConfig() !== undefined;

export const redirectToGoogle = async () => {
   const config = getConfig();
   if (!config) {
      throw new Response("Innlogging med Google er ikke satt opp", { status: 404 });
   }
   const state = randomBytes(32).toString("base64url");
   const codeVerifier = randomBytes(32).toString("base64url");
   const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
   url.search = new URLSearchParams({
      response_type: "code",
      client_id: config.clientId,
      redirect_uri: config.callback,
      scope: "openid profile email",
      state,
      code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account",
   }).toString();
   return redirect(url.toString(), {
      headers: { "Set-Cookie": await googleLoginCookie.serialize({ state, codeVerifier }) },
   });
};

export const getGoogleProfile = async (request: Request): Promise<Auth0User> => {
   const config = getConfig();
   const params = new URL(request.url).searchParams;
   const code = params.get("code");
   const saved = (await googleLoginCookie.parse(request.headers.get("Cookie"))) as {
      state: string;
      codeVerifier: string;
   } | null;
   if (!config || !code || !saved || saved.state !== params.get("state")) {
      throw new Error("Ugyldig svar fra Google");
   }
   const claims = await fetchClaims(config, code, saved.codeVerifier);
   return {
      // The same id as Auth0 gave Google users, so that they keep their external user
      id: `google-oauth2|${claims.sub}`,
      email: claims.email,
      name: claims.name,
      photo: claims.picture,
   };
};
