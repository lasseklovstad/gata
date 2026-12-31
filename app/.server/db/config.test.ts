import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
   vi.unstubAllEnvs();
   vi.resetModules();
});

it("refuses to start without a database, instead of using a temporary one", async () => {
   vi.resetModules();
   vi.stubEnv("APP_DATABASE_URL", undefined);
   await expect(import("db/config.server")).rejects.toThrow("APP_DATABASE_URL");
});
