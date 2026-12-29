import { isCorrectPassword } from "~/.server/db/password";
import { findExternalUserForLogin } from "~/.server/db/user";
import type { LoginProfile } from "~/types/LoginProfile";
import { normalizeEmail } from "~/utils/emailUtils";

import { getClientIp } from "./clientIp";
import { sendEmails } from "./email";
import { isWithinLimit, resetLimit } from "./rateLimit";
import { createLoginCode, LOGIN_CODE_MINUTES } from "../db/loginCode";

const isIpWithinLimit = (request: Request, name: string, max: number) => {
   const ip = getClientIp(request);
   return !ip || isWithinLimit(`${name}-ip:${ip}`, { max, minutes: 60 });
};

const getEmailKey = (request: Request, name: string, email: string) =>
   `${name}:${normalizeEmail(email)}:${getClientIp(request)}`;

type EmailLimit = { max: number; maxFromAllIps: number; minutes: number };

/**
 * The strict limit is per IP, so that a stranger can't lock someone out by using up their attempts.
 * The limit across all IPs stops guessing from many places at once. Attempts that are already refused
 * don't count towards it, since one IP could then use it up alone.
 */
const isEmailWithinLimit = (
   request: Request,
   name: string,
   email: string,
   { max, maxFromAllIps, minutes }: EmailLimit
) =>
   isWithinLimit(getEmailKey(request, name, email), { max, minutes }) &&
   isWithinLimit(`${name}:${normalizeEmail(email)}`, { max: maxFromAllIps, minutes });

/** @returns the id of the code, which is needed together with the code to log in */
export const sendLoginCode = async (request: Request, email: string) => {
   const isAllowed =
      isIpWithinLimit(request, "code", 30) &&
      isEmailWithinLimit(request, "code", email, { max: 5, maxFromAllIps: 20, minutes: 60 });
   if (!isAllowed) {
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
   return isSent ? ({ status: "sent", id } as const) : ({ status: "failed" } as const);
};

export const checkPassword = async (request: Request, email: string, password: string) => {
   const isAllowed =
      isIpWithinLimit(request, "password", 100) &&
      isEmailWithinLimit(request, "password", email, { max: 10, maxFromAllIps: 100, minutes: 15 });
   if (!isAllowed) {
      return "limited";
   }
   if (!(await isCorrectPassword(email, password))) {
      return "wrong";
   }
   resetLimit(getEmailKey(request, "password", email));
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
