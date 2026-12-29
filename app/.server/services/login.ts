import { isCorrectPassword } from "~/.server/db/password";
import { findExternalUserForLogin } from "~/.server/db/user";
import type { LoginProfile } from "~/types/LoginProfile";
import { normalizeEmail } from "~/utils/emailUtils";

import { getClientNetwork } from "./clientIp";
import { sendEmails } from "./email";
import { getKnownBrowserId } from "./knownBrowser";
import { isWithinLimit, resetLimit, undoAttempt } from "./rateLimit";
import { createLoginCode, LOGIN_CODE_MINUTES } from "../db/loginCode";

const isNetworkWithinLimit = (request: Request, name: string, max: number) => {
   const network = getClientNetwork(request);
   return !network || isWithinLimit(`${name}-ip:${network}`, { max, minutes: 60 });
};

type EmailLimit = { max: number; maxFromAllNetworks: number; minutes: number };

/**
 * The strict limit is per network, so that a stranger can't lock someone out by using up their attempts.
 * The limit across all networks stops guessing from many places at once. Someone with many networks can use
 * that up, so browsers that have logged in with the email before only have a limit of their own.
 */
const getEmailLimits = async (
   request: Request,
   name: string,
   email: string,
   { max, maxFromAllNetworks, minutes }: EmailLimit
) => {
   const emailKey = `${name}:${normalizeEmail(email)}`;
   const browserId = await getKnownBrowserId(request, email);
   if (browserId) {
      return [{ key: `${emailKey}:browser:${browserId}`, max, minutes }];
   }
   return [
      { key: `${emailKey}:network:${getClientNetwork(request)}`, max, minutes },
      { key: emailKey, max: maxFromAllNetworks, minutes },
   ];
};

/**
 * Attempts that are refused by the first limit don't count towards the next, since one network could then use
 * up the limit across all networks alone.
 */
const isWithinAll = (limits: Awaited<ReturnType<typeof getEmailLimits>>) =>
   limits.every(({ key, ...limit }) => isWithinLimit(key, limit));

/** @returns the id of the code, which is needed together with the code to log in */
export const sendLoginCode = async (request: Request, email: string) => {
   const emailLimits = await getEmailLimits(request, "code", email, { max: 5, maxFromAllNetworks: 20, minutes: 60 });
   if (!isNetworkWithinLimit(request, "code", 30) || !isWithinAll(emailLimits)) {
      return { status: "limited" } as const;
   }
   const { id, code } = await createLoginCode(email);
   if (process.env.NODE_ENV === "development") {
      // The code is read from the console, so logging in works without a Resend key
      console.log(`Login code for ${email}: ${code}`);
      return { status: "sent", id } as const;
   }
   const isSent = await sendEmails([
      {
         to: normalizeEmail(email),
         subject: `${code} er koden din til Gata`,
         html: `<p>Hei!</p>
<p>Skriv inn denne koden for å logge inn på Gata:</p>
<p style="font-size: 32px; font-weight: bold; letter-spacing: 4px">${code}</p>
<p>Koden virker i ${LOGIN_CODE_MINUTES} minutter. Ikke del den med noen.</p>
<p>Hvis du ikke prøvde å logge inn, kan du se bort fra denne e-posten.</p>`,
      },
   ]);
   if (!isSent) {
      // Otherwise those who retry while email is down are still blocked when it works again
      emailLimits.forEach(({ key }) => undoAttempt(key));
      return { status: "failed" } as const;
   }
   return { status: "sent", id } as const;
};

export const checkPassword = async (request: Request, email: string, password: string) => {
   const emailLimits = await getEmailLimits(request, "password", email, {
      max: 10,
      maxFromAllNetworks: 100,
      minutes: 15,
   });
   if (!isNetworkWithinLimit(request, "password", 100) || !isWithinAll(emailLimits)) {
      return "limited";
   }
   if (!(await isCorrectPassword(email, password))) {
      return "wrong";
   }
   resetLimit(emailLimits[0].key);
   return "ok";
};

/** Only call this when the person has proven that they own the email */
export const getLoginProfile = async (verifiedEmail: string): Promise<LoginProfile | "conflict"> => {
   const externalUser = await findExternalUserForLogin(verifiedEmail);
   if (externalUser === "conflict") {
      return "conflict";
   }
   if (!externalUser) {
      return { id: `email|${crypto.randomUUID()}`, email: verifiedEmail, name: undefined, photo: undefined };
   }
   const { id, email, name, picture } = externalUser;
   return { id, email, name, photo: picture ?? undefined };
};
