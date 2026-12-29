import { isCorrectPassword } from "~/.server/db/password";
import { findExternalUserForLogin } from "~/.server/db/user";
import type { LoginProfile } from "~/types/LoginProfile";
import { normalizeEmail } from "~/utils/emailUtils";

import { sendEmails } from "./email";
import { isWithinLimit, resetLimit } from "./rateLimit";
import { createLoginCode, LOGIN_CODE_MINUTES } from "../db/loginCode";

// Set by Fly's proxy, which overwrites any value the client sends
const getClientIp = (request: Request) => request.headers.get("Fly-Client-IP");

const isIpWithinLimit = (request: Request, name: string, max: number) => {
   const ip = getClientIp(request);
   return !ip || isWithinLimit(`${name}-ip:${ip}`, { max, minutes: 60 });
};

/** @returns the id of the code, which is needed together with the code to log in */
export const sendLoginCode = async (request: Request, email: string) => {
   const isAllowed =
      isIpWithinLimit(request, "code", 30) && isWithinLimit(`code:${normalizeEmail(email)}`, { max: 5, minutes: 60 });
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
   const key = `password:${normalizeEmail(email)}`;
   if (!isIpWithinLimit(request, "password", 100) || !isWithinLimit(key, { max: 10, minutes: 15 })) {
      return "limited";
   }
   if (!(await isCorrectPassword(email, password))) {
      return "wrong";
   }
   resetLimit(key);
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
