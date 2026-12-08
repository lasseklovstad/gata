import { expect, test } from "@playwright/test";

// Source maps are only for Sentry. They must never be served, and a missing asset
// must be a plain 404, not an app page: Sentry would try to parse that HTML as a source map.
test("Should not serve source maps", async ({ page, request }) => {
   const scripts: string[] = [];
   page.on("response", (response) => {
      if (response.url().includes("/assets/") && response.url().endsWith(".js")) scripts.push(response.url());
   });
   await page.goto("/");
   expect(scripts.length).toBeGreaterThan(0);

   const mapResponse = await request.get(`${scripts[0]}.map`);
   expect(mapResponse.status()).toBe(404);
});

test("Should return 404 for a missing asset", async ({ request }) => {
   const response = await request.get("/assets/does-not-exist.js.map");
   expect(response.status()).toBe(404);
   expect(await response.text()).not.toContain("<html");
});
