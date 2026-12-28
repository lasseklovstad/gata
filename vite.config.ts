import { reactRouter } from "@react-router/dev/vite";
import { sentryReactRouter, type SentryReactRouterBuildOptions } from "@sentry/react-router";
import tailwindcss from "@tailwindcss/vite";
import checker from "vite-plugin-checker";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

const sentryConfig: SentryReactRouterBuildOptions = {
   org: "gata-kp",
   project: "javascript-react-router",
   // An auth token is required for uploading source maps;
   // store it in an environment variable to keep it secure.
   authToken: process.env.SENTRY_AUTH_TOKEN,
   release: { name: process.env.COMMIT_SHA },
   sourcemaps: {
      filesToDeleteAfterUpload: ["./build/**/*.map"],
   },
};

export default defineConfig((config) => ({
   ssr: {
      noExternal: ["react-easy-crop", "tslib"],
   },
   build: {
      // "hidden": generate maps for Sentry, but leave out the sourceMappingURL comment.
      // The maps are deleted after upload, so a comment would point to a URL that doesn't exist.
      sourcemap: "hidden",
   },
   server: {
      port: 3000,
   },
   plugins: [
      tailwindcss(),
      reactRouter(),
      tsconfigPaths(),
      process.env.NODE_ENV === "development" ? checker({ typescript: true }) : undefined,
      process.env.SENTRY_AUTH_TOKEN ? sentryReactRouter(sentryConfig, config) : undefined,
   ],
   test: {
      environment: "node",
      dir: "./app",
      include: ["**/*.test.ts"],
      setupFiles: ["./tests/vitestSetup.ts"],
      clearMocks: true,
      maxWorkers: 1,
      env: {
         APP_DATABASE_URL: "sqlite_test.db",
         RESEND_API_KEY: "test_key",
         AUTH0_COOKIE_SECRET: "test_secret",
         GOOGLE_CLIENT_ID: "test_client",
         GOOGLE_CLIENT_SECRET: "test_client_secret",
         GOOGLE_CALLBACK: "http://localhost:3000/login/google-callback",
      },
   },
}));
