import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmails } from "./email";

const fetchMock = vi.fn<typeof fetch>();

const createEmails = (count: number) =>
   Array.from({ length: count }, (_, i) => ({ to: `user${i}@example.com`, subject: "Hei", html: "<p>Hei</p>" }));

const getSentBatch = (call: number) =>
   JSON.parse(fetchMock.mock.calls[call][1]?.body as string) as { from: string; to: string }[];

describe("sendEmails", () => {
   beforeEach(() => {
      vi.stubGlobal("fetch", fetchMock);
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      fetchMock.mockImplementation(() => Promise.resolve(new Response("{}")));
   });

   afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      fetchMock.mockReset();
   });

   it("sends one email per recipient in a single request", async () => {
      expect(await sendEmails(createEmails(2))).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(getSentBatch(0).map((email) => email.to)).toEqual(["user0@example.com", "user1@example.com"]);
      expect(getSentBatch(0)[0].from).toBe("Hesten Blå <hesten.bla@gataersamla.no>");
   });

   it("splits into batches of 100", async () => {
      expect(await sendEmails(createEmails(101))).toBe(true);
      expect(getSentBatch(0)).toHaveLength(100);
      expect(getSentBatch(1)).toHaveLength(1);
   });

   it("does not call Resend without recipients", async () => {
      expect(await sendEmails([])).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it("returns false when Resend rejects the request", async () => {
      fetchMock.mockResolvedValue(new Response("quota exceeded", { status: 429 }));
      expect(await sendEmails(createEmails(1))).toBe(false);
   });

   it("returns false on network errors", async () => {
      fetchMock.mockRejectedValue(new Error("offline"));
      expect(await sendEmails(createEmails(1))).toBe(false);
   });
});
