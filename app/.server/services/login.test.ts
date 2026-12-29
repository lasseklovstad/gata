import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { checkPassword, getLoginProfile, sendLoginCode } from "./login";
import { redeemLoginCode } from "../db/loginCode";
import { hasPassword, setPassword } from "../db/password";
import { deleteExternalUser, insertOrUpdateExternalUser, insertUser, updateLinkedExternalUsers } from "../db/user";

const server = setupServer(http.post("https://api.resend.com/emails/batch", () => HttpResponse.json({ data: [] })));
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

const request = new Request("http://localhost/login");

const createRequestFrom = (ip: string) => new Request("http://localhost/login", { headers: { "Fly-Client-IP": ip } });

const addExternalUser = (id: string, email: string) =>
   insertOrUpdateExternalUser({ id, email, name: id, photo: undefined });

describe("getLoginProfile", () => {
   it("finds the external user from Auth0, regardless of upper and lower case", async () => {
      await addExternalUser("auth0|kari", "Kari@Example.com");
      expect(await getLoginProfile("kari@example.com")).toMatchObject({ id: "auth0|kari", name: "auth0|kari" });
   });

   it("prefers the external user that is linked to a user", async () => {
      await addExternalUser("auth0|kari", "kari@example.com");
      await insertUser("auth0|kari");
      await addExternalUser("google-oauth2|kari", "kari@example.com");
      expect(await getLoginProfile("kari@example.com")).toMatchObject({ id: "auth0|kari" });
   });

   it("prefers the primary external user when several are linked to the same user", async () => {
      await addExternalUser("auth0|kari", "kari@example.com");
      await addExternalUser("google-oauth2|kari", "kari@example.com");
      const userId = await insertUser("google-oauth2|kari");
      await updateLinkedExternalUsers(userId, ["auth0|kari", "google-oauth2|kari"]);
      expect(await getLoginProfile("kari@example.com")).toMatchObject({ id: "google-oauth2|kari" });
   });

   it("refuses to choose when the email belongs to different users", async () => {
      await addExternalUser("auth0|kari", "felles@example.com");
      await addExternalUser("auth0|ola", "felles@example.com");
      await insertUser("auth0|kari");
      await insertUser("auth0|ola");
      expect(await getLoginProfile("felles@example.com")).toBe("conflict");
   });
});

describe("checkPassword", () => {
   it("only accepts the password that was chosen for the email", async () => {
      await setPassword("Kari@example.com", "riktig passord");
      await setPassword("ola@example.com", "et annet passord");
      expect(await checkPassword(request, "kari@example.com", "riktig passord")).toBe("ok");
      expect(await checkPassword(request, "kari@example.com", "et annet passord")).toBe("wrong");
      expect(await checkPassword(request, "ukjent@example.com", "riktig passord")).toBe("wrong");
   });

   it("stops accepting the right password after ten wrong attempts", async () => {
      await setPassword("gjettet@example.com", "riktig passord");
      for (let i = 0; i < 10; i++) {
         expect(await checkPassword(request, "gjettet@example.com", "feil passord")).toBe("wrong");
      }
      expect(await checkPassword(request, "gjettet@example.com", "riktig passord")).toBe("limited");
   });

   it(
      "still accepts the right password when someone else has guessed too many times",
      { timeout: 30_000 },
      async () => {
         await setPassword("plaget@example.com", "riktig passord");
         const stranger = createRequestFrom("192.0.2.1");
         for (let i = 0; i < 30; i++) {
            await checkPassword(stranger, "plaget@example.com", "feil passord");
         }
         expect(await checkPassword(stranger, "plaget@example.com", "riktig passord")).toBe("limited");
         expect(await checkPassword(createRequestFrom("192.0.2.2"), "plaget@example.com", "riktig passord")).toBe("ok");
      }
   );

   it("stops guessing that is spread over many IP addresses", { timeout: 30_000 }, async () => {
      await setPassword("angrepet@example.com", "riktig passord");
      // At the same time, since checking a password is slow on purpose
      await Promise.all(
         Array.from({ length: 100 }, (_, i) =>
            checkPassword(createRequestFrom(`198.51.100.${i}`), "angrepet@example.com", "feil passord")
         )
      );
      expect(await checkPassword(createRequestFrom("192.0.2.3"), "angrepet@example.com", "riktig passord")).toBe(
         "limited"
      );
   });
});

describe("sendLoginCode", () => {
   it("stops sending codes to the same email after five in an hour", async () => {
      for (let i = 0; i < 5; i++) {
         expect((await sendLoginCode(request, "mange@example.com")).status).toBe("sent");
      }
      expect((await sendLoginCode(request, "Mange@example.com")).status).toBe("limited");
   });

   it("still sends a code when someone else has asked for too many", async () => {
      const stranger = createRequestFrom("192.0.2.4");
      for (let i = 0; i < 25; i++) {
         await sendLoginCode(stranger, "spammet@example.com");
      }
      expect((await sendLoginCode(createRequestFrom("192.0.2.5"), "spammet@example.com")).status).toBe("sent");
   });

   it("stops sending codes to the same email after twenty in an hour from different IP addresses", async () => {
      for (let i = 0; i < 20; i++) {
         expect((await sendLoginCode(createRequestFrom(`203.0.113.${i}`), "mal@example.com")).status).toBe("sent");
      }
      expect((await sendLoginCode(createRequestFrom("192.0.2.6"), "mal@example.com")).status).toBe("limited");
   });

   it("reports when the email could not be sent", async () => {
      server.use(http.post("https://api.resend.com/emails/batch", () => HttpResponse.error(), { once: true }));
      expect((await sendLoginCode(request, "nede@example.com")).status).toBe("failed");
   });

   it("gives a working code in the console in development, even when Resend rejects the API key", async () => {
      server.use(http.post("https://api.resend.com/emails/batch", () => new HttpResponse(null, { status: 401 })));
      vi.stubEnv("NODE_ENV", "development");
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
      onTestFinished(() => {
         server.resetHandlers();
         vi.unstubAllEnvs();
         log.mockRestore();
      });

      const result = await sendLoginCode(request, "utvikler@example.com");
      const printedCode = /\d{6}$/.exec(String(log.mock.lastCall?.[0]))?.[0] ?? "";
      expect(await redeemLoginCode(result.id ?? "", printedCode)).toMatchObject({ email: "utvikler@example.com" });
   });
});

describe("deleteExternalUser", () => {
   it("deletes the password when nobody else has the email", async () => {
      await addExternalUser("auth0|kari", "kari@example.com");
      await addExternalUser("google-oauth2|kari", "kari@example.com");
      await setPassword("kari@example.com", "riktig passord");
      await deleteExternalUser("auth0|kari");
      expect(await hasPassword("kari@example.com")).toBe(true);
      await deleteExternalUser("google-oauth2|kari");
      expect(await hasPassword("kari@example.com")).toBe(false);
   });
});
