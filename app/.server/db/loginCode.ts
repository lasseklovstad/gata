import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { and, eq, gt, lt, sql } from "drizzle-orm";

import { db } from "db/config.server";
import { loginCode } from "db/schema";
import { normalizeEmail } from "~/utils/emailUtils";
import { LOGIN_CODE_LENGTH } from "~/utils/schemas/loginSchema";

export const LOGIN_CODE_MINUTES = 10;
/** How long the browser remembers which code it's waiting for, so that an expired code can be explained */
export const PENDING_CODE_MINUTES = 60;
const MAX_ATTEMPTS = 5;

// Keyed with a secret, since a plain hash of so few digits can be reversed by trying them all
const hashCode = (id: string, code: string) =>
   createHmac("sha256", process.env.AUTH0_COOKIE_SECRET).update(`login-code:${id}:${code}`).digest("hex");

export const createLoginCode = async (email: string) => {
   const id = crypto.randomUUID();
   const code = randomInt(10 ** LOGIN_CODE_LENGTH)
      .toString()
      .padStart(LOGIN_CODE_LENGTH, "0");
   // Expired codes are kept for as long as a browser can ask about them, so a missing code means that it was used
   await db.delete(loginCode).where(lt(loginCode.expiresAt, Date.now() - PENDING_CODE_MINUTES * 60 * 1000));
   await db.insert(loginCode).values({
      id,
      email: normalizeEmail(email),
      codeHash: hashCode(id, code),
      expiresAt: Date.now() + LOGIN_CODE_MINUTES * 60 * 1000,
   });
   return { id, code };
};

export const isLoginCodeUsed = async (id: string) =>
   (await db.query.loginCode.findFirst({ where: eq(loginCode.id, id) })) === undefined;

/**
 * A code can only be used once, and stops working after too many wrong attempts.
 * @returns the email the code was sent to if it's correct
 */
export const redeemLoginCode = async (id: string, code: string) => {
   // Count the attempt before checking the code, so parallel requests can't get extra attempts
   const attempts = await db
      .update(loginCode)
      .set({ attempts: sql`${loginCode.attempts} + 1` })
      .where(and(eq(loginCode.id, id), lt(loginCode.attempts, MAX_ATTEMPTS), gt(loginCode.expiresAt, Date.now())))
      .returning();
   const attempt = attempts.at(0);
   if (!attempt) {
      return { status: "expired" } as const;
   }
   if (!timingSafeEqual(Buffer.from(hashCode(id, code)), Buffer.from(attempt.codeHash))) {
      return { status: "wrong" } as const;
   }
   const deleted = await db.delete(loginCode).where(eq(loginCode.id, id)).returning();
   return deleted.length > 0 ? ({ status: "ok", email: attempt.email } as const) : ({ status: "expired" } as const);
};
