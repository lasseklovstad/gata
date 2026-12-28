import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { sendEmails } from "./email";

type DeliveredEmail = { from: string; to: string; subject: string; html: string };

const BATCH_URL = "https://api.resend.com/emails/batch";
const DAILY_QUOTA = 150;

let delivered: DeliveredEmail[] = [];

// Enforces the same documented limits as Resend's batch endpoint
const server = setupServer(
   http.post<never, DeliveredEmail[]>(BATCH_URL, async ({ request }) => {
      const emails = await request.json();
      if (request.headers.get("Authorization") !== "Bearer test_key") {
         return HttpResponse.json({ name: "missing_api_key" }, { status: 401 });
      }
      if (!request.headers.get("User-Agent")) {
         return HttpResponse.json({ name: "forbidden" }, { status: 403 });
      }
      if (emails.length > 100) {
         return HttpResponse.json({ name: "validation_error" }, { status: 422 });
      }
      if (delivered.length + emails.length > DAILY_QUOTA) {
         return HttpResponse.json({ name: "daily_quota_exceeded" }, { status: 429 });
      }
      delivered.push(...emails);
      return HttpResponse.json({ data: emails.map(() => ({ id: crypto.randomUUID() })) });
   })
);

const makeResendUnreachable = () => server.use(http.post(BATCH_URL, () => HttpResponse.error()));

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
   server.resetHandlers();
   delivered = [];
});
afterAll(() => server.close());

const createEmails = (count: number) =>
   Array.from({ length: count }, (_, i) => ({
      to: `user${i}@example.com`,
      subject: `Hei ${i}`,
      html: `<p>Hei på deg ${i}</p>`,
   }));

describe("sendEmails", () => {
   it("delivers a separate email to each recipient", async () => {
      expect(await sendEmails(createEmails(2))).toBe(true);
      const from = "Hesten Blå <hesten.bla@gataersamla.no>";
      expect(delivered).toEqual([
         { from, to: "user0@example.com", subject: "Hei 0", html: "<p>Hei på deg 0</p>" },
         { from, to: "user1@example.com", subject: "Hei 1", html: "<p>Hei på deg 1</p>" },
      ]);
   });

   it("delivers to more recipients than Resend accepts in one request", async () => {
      const emails = createEmails(101);
      expect(await sendEmails(emails)).toBe(true);
      expect(delivered.map((email) => email.to)).toEqual(emails.map((email) => email.to));
   });

   it("reports failure when the quota runs out before everyone has received the email", async () => {
      expect(await sendEmails(createEmails(DAILY_QUOTA + 1))).toBe(false);
   });

   it("reports failure when Resend can't be reached", async () => {
      makeResendUnreachable();
      expect(await sendEmails(createEmails(1))).toBe(false);
   });

   it("succeeds without recipients, even when Resend can't be reached", async () => {
      makeResendUnreachable();
      expect(await sendEmails([])).toBe(true);
   });
});
