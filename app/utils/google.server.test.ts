import { createHash } from "node:crypto";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getGoogleProfile, redirectToGoogle } from "./google.server";

let codeChallenge: string | null = null;
let emailVerified = true;

const toBase64Url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

// Checks the same things as Google does before it gives out a token
const server = setupServer(
   http.post("https://oauth2.googleapis.com/token", async ({ request }) => {
      const form = new URLSearchParams(await request.text());
      const challenge = createHash("sha256")
         .update(form.get("code_verifier") ?? "")
         .digest("base64url");
      if (
         form.get("code") !== "good_code" ||
         form.get("client_secret") !== "test_client_secret" ||
         form.get("redirect_uri") !== "http://localhost:3000/login/google-callback" ||
         challenge !== codeChallenge
      ) {
         return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
      }
      const claims = { sub: "123", email: "kari@example.com", email_verified: emailVerified, name: "Kari Ærlig" };
      return HttpResponse.json({ id_token: `${toBase64Url({ alg: "RS256" })}.${toBase64Url(claims)}.signature` });
   })
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

const startLogin = async () => {
   const response = await redirectToGoogle();
   const params = new URL(response.headers.get("Location") ?? "").searchParams;
   codeChallenge = params.get("code_challenge");
   return { state: params.get("state") ?? "", cookie: response.headers.get("Set-Cookie")?.split(";")[0] ?? "" };
};

const createCallback = (state: string, cookie: string) =>
   new Request(`http://localhost:3000/login/google-callback?code=good_code&state=${state}`, {
      headers: { Cookie: cookie },
   });

describe("getGoogleProfile", () => {
   it("gives the same id as Auth0 used for the Google user", async () => {
      const { state, cookie } = await startLogin();
      expect(await getGoogleProfile(createCallback(state, cookie))).toEqual({
         id: "google-oauth2|123",
         email: "kari@example.com",
         name: "Kari Ærlig",
         photo: undefined,
      });
   });

   it("rejects a callback that was started in another browser", async () => {
      const { state } = await startLogin();
      const other = await startLogin();
      await expect(getGoogleProfile(createCallback(state, other.cookie))).rejects.toThrow("Ugyldig svar fra Google");
      await expect(getGoogleProfile(createCallback(state, ""))).rejects.toThrow("Ugyldig svar fra Google");
   });

   it("rejects an email that Google has not verified", async () => {
      emailVerified = false;
      const { state, cookie } = await startLogin();
      await expect(getGoogleProfile(createCallback(state, cookie))).rejects.toThrow("email_verified");
   });
});
