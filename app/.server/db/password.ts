import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "db/config.server";
import { passwordCredential } from "db/schema";
import { normalizeEmail } from "~/utils/emailUtils";

// One of OWASP's recommended settings. Uses 32 MB per hash, which the 1 GB server can handle.
// https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt
const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 32;

type ScryptParams = typeof PARAMS;

const deriveKey = (password: string, salt: Buffer, params: ScryptParams) =>
   new Promise<Buffer>((resolve, reject) => {
      // NFKC: the same password can be encoded differently by different keyboards
      scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { ...params, maxmem: 64 * 1024 * 1024 }, (error, key) =>
         error ? reject(error) : resolve(key)
      );
   });

// The settings are stored with the hash, so they can be raised later without breaking old passwords
const hashPassword = async (password: string) => {
   const salt = randomBytes(16);
   const key = await deriveKey(password, salt, PARAMS);
   return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
};

const getPasswordHash = async (email: string) => {
   const credential = await db.query.passwordCredential.findFirst({
      where: eq(passwordCredential.email, normalizeEmail(email)),
   });
   return credential?.passwordHash;
};

export const hasPassword = async (email: string) => (await getPasswordHash(email)) !== undefined;

/**
 * Stored in the session, so that choosing a new password logs out everyone who logged in before it.
 * Keyed with a secret, since the session can be read by the browser.
 * @returns a value that changes each time a password is chosen, or undefined if the email has no password
 */
export const getPasswordVersion = async (email: string) => {
   const passwordHash = await getPasswordHash(email);
   return (
      passwordHash &&
      createHmac("sha256", process.env.AUTH0_COOKIE_SECRET).update(`password-version:${passwordHash}`).digest("hex")
   );
};

export const setPassword = async (email: string, password: string) => {
   const passwordHash = await hashPassword(password);
   await db
      .insert(passwordCredential)
      .values({ email: normalizeEmail(email), passwordHash })
      .onConflictDoUpdate({ target: passwordCredential.email, set: { passwordHash } });
};

export const deletePassword = async (email: string) => {
   await db.delete(passwordCredential).where(eq(passwordCredential.email, normalizeEmail(email)));
};

export const isCorrectPassword = async (email: string, password: string) => {
   const passwordHash = await getPasswordHash(email);
   if (!passwordHash) {
      // Spend the same time as for a real password, so the response time doesn't reveal who has one
      await deriveKey(password, randomBytes(16), PARAMS);
      return false;
   }
   const [, N, r, p, salt, expectedKey] = passwordHash.split("$");
   const key = await deriveKey(password, Buffer.from(salt, "base64"), { N: Number(N), r: Number(r), p: Number(p) });
   return timingSafeEqual(key, Buffer.from(expectedKey, "base64"));
};
