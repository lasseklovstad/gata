import type { PlaywrightTestConfig } from "@playwright/test";
import { devices } from "@playwright/test";
import "dotenv/config";
import webpush from "web-push";

import { azuriteAccount, getAzuriteEndpoint } from "./e2e/azuriteConfig.mjs";

const azuriteEndpoint = getAzuriteEndpoint();
// The ones in CI are not valid, and then nothing is sent to the push service
const vapidKeys = webpush.generateVAPIDKeys();

/**
 * See https://playwright.dev/docs/test-configuration.
 */
const config: PlaywrightTestConfig = {
   testDir: "./e2e/tests",
   /* Maximum time one test can run for. */
   timeout: 30 * 1000,
   expect: {
      /**
       * Maximum time expect() should wait for the condition to be met.
       * For example in `await expect(locator).toHaveText();`
       */
      timeout: 5000,
   },
   /* Run tests in files in parallel */
   fullyParallel: false,
   /* Fail the build on CI if you accidentally left test.only in the source code. */
   forbidOnly: !!process.env.CI,
   /* Retry on CI only */
   retries: 0,
   /* Opt out of parallel tests on CI. */
   workers: 1,
   /* Reporter to use. See https://playwright.dev/docs/test-reporters */
   reporter: [["html"], ["line"]],
   /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
   use: {
      /* Maximum time each action such as `click()` can take. Defaults to 0 (no limit). */
      actionTimeout: 0,
      /* Base URL to use in actions like `await page.goto('/')`. */
      // baseURL: 'http://localhost:3000',

      /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
      trace: process.env.CI ? "retain-on-failure" : "on",
      baseURL: process.env.PLAYWRIGHT_BASE_URL,
   },
   projects: [
      {
         name: "setup",
         use: {
            ...devices["Desktop Chrome"],
         },
         testMatch: ["globalSetup.spec.ts"],
      },
      {
         name: "main",
         dependencies: ["setup"],
         use: {
            ...devices["Desktop Chrome"],
         },
         testIgnore: ["globalSetup.spec.ts"],
      },
   ],
   webServer: [
      {
         // Includes downloading the image the first time
         timeout: 120 * 1000,
         command: "node ./e2e/azurite.mjs",
         // Killing it right away would leave the container running
         gracefulShutdown: { signal: "SIGTERM", timeout: 10 * 1000 },
         // Lists the container that is created last, so this answers when everything is ready
         url: `${azuriteEndpoint}/gata?restype=container&comp=list`,
         reuseExistingServer: !process.env.CI,
      },
      {
         timeout: 30 * 1000,
         // mailbox.mjs catches the emails, so tests can read the login codes and nothing is sent
         command: "node --import ./e2e/mailbox.mjs --import ./instrument.server.mjs ./server.mjs",
         env: {
            RESEND_API_KEY: "test_key",
            PWA_PUBLIC_KEY: vapidKeys.publicKey,
            PWA_PRIVATE_KEY: vapidKeys.privateKey,
            AZURE_BLOB_ENDPOINT: azuriteEndpoint,
            AZURE_BLOB_NAME: azuriteAccount.name,
            AZURE_BLOB_KEY: azuriteAccount.key,
         },
         url: process.env.PLAYWRIGHT_BASE_URL + "/health",
         reuseExistingServer: !process.env.CI,
      },
   ],
};

export default config;
