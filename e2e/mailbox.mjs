import { appendFileSync, writeFileSync } from "node:fs";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

// Loaded into the app server during e2e tests. Saves emails to a file instead of sending them.
const MAILBOX = "e2e-mailbox.jsonl";

writeFileSync(MAILBOX, "");

setupServer(
   http.post("https://api.resend.com/emails/batch", async ({ request }) => {
      const emails = /** @type {object[]} */ (await request.json());
      emails.forEach((email) => appendFileSync(MAILBOX, `${JSON.stringify(email)}\n`));
      return HttpResponse.json({ data: emails.map(() => ({ id: crypto.randomUUID() })) });
   }),
   // A device that no longer has push
   http.post("https://push.example.com/gone", () => new HttpResponse(null, { status: 410 }))
).listen({ onUnhandledFrame: "bypass" });
