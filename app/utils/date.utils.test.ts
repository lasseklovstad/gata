import { afterEach, expect, it, vi } from "vitest";

import { formatCountdown, getDateInNorway } from "./date.utils";

afterEach(() => {
   vi.unstubAllEnvs();
   vi.resetModules();
});

it("changes day at midnight in Norway, in summer and winter time", () => {
   expect(getDateInNorway(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
   expect(getDateInNorway(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
   expect(getDateInNorway(new Date("2026-12-31T22:59:00Z"))).toBe("2026-12-31");
   expect(getDateInNorway(new Date("2026-12-31T23:00:00Z"))).toBe("2027-01-01");
});

it("counts calendar days, also when the clocks change", () => {
   expect(formatCountdown("2026-03-28", "2026-03-28")).toBe("I dag");
   expect(formatCountdown("2026-03-29", "2026-03-28")).toBe("I morgen");
   expect(formatCountdown("2026-03-30", "2026-03-28")).toBe("Om 2 dager");
   expect(formatCountdown("2027-01-01", "2026-12-20")).toBe("Om 12 dager");
});

it.each(["UTC", "Europe/Oslo", "America/New_York"])(
   "shows Norwegian time when the device is in %s",
   async (timeZone) => {
      vi.stubEnv("TZ", timeZone);
      // The formatters read the time zone of the device when they are created
      vi.resetModules();
      const { formatDateTime, formatShortDate } = await import("./date.utils");

      expect(formatShortDate(new Date("2026-06-01T22:30:00Z"))).toBe("2.6.2026");
      expect(formatDateTime(new Date("2026-06-01T22:30:00Z"))).toBe("02.06.2026 00:30");
      expect(formatDateTime(new Date("2026-12-31T23:05:00Z"))).toBe("01.01.2027 00:05");
   }
);
