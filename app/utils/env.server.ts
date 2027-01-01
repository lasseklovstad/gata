import { z } from "zod";

const schema = z.object({
   NODE_ENV: z.enum(["production", "development", "test"] as const),
   APP_DATABASE_URL: z.string(),
   DEFAULT_CONTINGENT_SIZE: z.string(),
   CONTINGENT_BANK: z.string(),
   MAKE_FIRST_USER_ADMIN: z.string().optional(),
   RESEND_API_KEY: z.string(),
   // Where links in emails about events lead. Falls back to the address of the request.
   APP_ORIGIN: z.string().url().optional(),
   // Only "true" in production, so a copy of the production database doesn't send reminders or publish the yearly recap
   SEND_REMINDERS: z.string().optional(),
   PWA_PUBLIC_KEY: z.string(),
   PWA_PRIVATE_KEY: z.string(),
   IMAGE_DIR: z.string(),
   SENTRY_DSN: z.string(),
   // Signs the sessions. Named after Auth0, which used to handle logins.
   AUTH0_COOKIE_SECRET: z.string(),
   //Versioning
   COMMIT_SHA: z.string().optional(),
   // Blob storage for uploading files
   AZURE_BLOB_NAME: z.string(),
   AZURE_BLOB_KEY: z.string(),
});

/** The Host header is chosen by the client, so in production the address comes from the configuration */
export const getAppOrigin = (request: Request) => process.env.APP_ORIGIN ?? new URL(request.url).origin;

/** For scheduled jobs, which have no request */
export const getAppOriginForJobs = () => process.env.APP_ORIGIN ?? "https://gataersamla.no";

type EnvSchema = z.infer<typeof schema>;

declare global {
   // eslint-disable-next-line @typescript-eslint/no-namespace
   namespace NodeJS {
      // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      interface ProcessEnv extends EnvSchema {}
   }
}

export function init() {
   const parsed = schema.safeParse(process.env);

   if (parsed.success === false) {
      console.error("❌ Invalid environment variables:", parsed.error.flatten().fieldErrors);

      throw new Error("Invalid environment variables");
   }
}

/**
 * This is used in both `entry.server.ts` and `root.tsx` to ensure that
 * the environment variables are set and globally available before the app is
 * started.
 *
 * NOTE: Do *not* add any environment variables in here that you do not wish to
 * be included in the client.
 * @returns all public ENV variables
 */
export function getEnv() {
   return {
      MODE: process.env.NODE_ENV,
      SENTRY_DSN: process.env.SENTRY_DSN,
      PWA_PUBLIC_KEY: process.env.PWA_PUBLIC_KEY,
      COMMIT_SHA: process.env.COMMIT_SHA,
   };
}

type ENV = ReturnType<typeof getEnv>;

declare global {
   var ENV: ENV;
   interface Window {
      ENV: ENV;
   }
}
