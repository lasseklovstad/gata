import { createHmac } from "node:crypto";

import { createCookie } from "react-router";

import { normalizeEmail } from "~/utils/emailUtils";

type KnownBrowser = { id: string; emailHashes: string[] };

const MAX_EMAILS = 10;

const knownBrowserCookie = createCookie("known_browser", {
   httpOnly: true,
   sameSite: "lax",
   path: "/",
   secure: process.env.NODE_ENV === "production",
   secrets: [process.env.AUTH0_COOKIE_SECRET],
   maxAge: 60 * 60 * 24 * 400, // 400 days
});

const parseKnownBrowser = async (request: Request) =>
   (await knownBrowserCookie.parse(request.headers.get("Cookie"))) as KnownBrowser | null;

// The cookie stays after logging out, so it must not reveal the emails to the next person that uses the browser
const hashEmail = (browserId: string, email: string) =>
   createHmac("sha256", process.env.AUTH0_COOKIE_SECRET)
      .update(`known-browser:${browserId}:${normalizeEmail(email)}`)
      .digest("hex");

/** @returns the id of the browser if someone has logged in with the email in it before */
export const getKnownBrowserId = async (request: Request, email: string) => {
   const browser = await parseKnownBrowser(request);
   return browser?.emailHashes.includes(hashEmail(browser.id, email)) ? browser.id : undefined;
};

/** Only call this when the person has logged in with the email. @returns the value for Set-Cookie */
export const rememberBrowser = async (request: Request, email: string) => {
   const { id, emailHashes } = (await parseKnownBrowser(request)) ?? { id: crypto.randomUUID(), emailHashes: [] };
   const newest = new Set([hashEmail(id, email), ...emailHashes]);
   return knownBrowserCookie.serialize({ id, emailHashes: [...newest].slice(0, MAX_EMAILS) } satisfies KnownBrowser);
};
