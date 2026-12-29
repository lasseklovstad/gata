import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { logIn } from "~/utils/auth.server";

import { checkPassword, getLoginProfile, sendLoginCode } from "./login";
import { redeemLoginCode } from "../db/loginCode";
import { hasPassword, setPassword } from "../db/password";
import { deleteExternalUser, insertOrUpdateExternalUser, insertUser, updateLinkedExternalUsers } from "../db/user";

const server = setupServer(http.post("https://api.resend.com/emails/batch", () => HttpResponse.json({ data: [] })));
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

const request = new Request("http://localhost/login");

const createRequestFrom = (ip: string) => new Request("http://localhost/login", { headers: { "Fly-Client-IP": ip } });

/** @returns a function that creates requests from a browser that has logged in with the email before */
const logInWithBrowser = async (email: string) => {
   const response = await logIn(request, { id: `email|${email}`, email, name: undefined, photo: undefined });
   const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
   return (ip: string) =>
      new Request("http://localhost/login", { headers: { "Fly-Client-IP": ip, Cookie: cookies.join("; ") } });
};

const guessPasswordFromManyIps = (email: string) =>
   // At the same time, since checking a password is slow on purpose
   Promise.all(
      Array.from({ length: 100 }, (_, i) => checkPassword(createRequestFrom(`198.51.100.${i}`), email, "feil passord"))
   );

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
      await guessPasswordFromManyIps("angrepet@example.com");
      expect(await checkPassword(createRequestFrom("192.0.2.3"), "angrepet@example.com", "riktig passord")).toBe(
         "limited"
      );
   });

   it(
      "still accepts the right password in a browser that has logged in before, when others guess from many IP addresses",
      { timeout: 30_000 },
      async () => {
         await setPassword("kjent@example.com", "riktig passord");
         const createKnownRequest = await logInWithBrowser("Kjent@example.com");
         await guessPasswordFromManyIps("kjent@example.com");
         expect(await checkPassword(createKnownRequest("192.0.2.7"), "kjent@example.com", "riktig passord")).toBe("ok");
      }
   );

   it("only trusts a browser for the email it has logged in with", { timeout: 30_000 }, async () => {
      await setPassword("offer@example.com", "riktig passord");
      const createStrangerRequest = await logInWithBrowser("fremmed@example.com");
      await guessPasswordFromManyIps("offer@example.com");
      expect(await checkPassword(createStrangerRequest("192.0.2.8"), "offer@example.com", "riktig passord")).toBe(
         "limited"
      );
   });

   it("limits guessing from a browser that has logged in before, even when it changes IP address", async () => {
      await setPassword("delt@example.com", "riktig passord");
      const createKnownRequest = await logInWithBrowser("delt@example.com");
      for (let i = 0; i < 10; i++) {
         await checkPassword(createKnownRequest(`203.0.113.${100 + i}`), "delt@example.com", "feil passord");
      }
      expect(await checkPassword(createKnownRequest("203.0.113.110"), "delt@example.com", "riktig passord")).toBe(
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

   it("still sends a code to a browser that has logged in before, when others ask from many IP addresses", async () => {
      const createKnownRequest = await logInWithBrowser("kjent-kode@example.com");
      for (let i = 0; i < 20; i++) {
         await sendLoginCode(createRequestFrom(`203.0.113.${i + 20}`), "kjent-kode@example.com");
      }
      expect((await sendLoginCode(createKnownRequest("192.0.2.9"), "kjent-kode@example.com")).status).toBe("sent");
   });

   it("counts all addresses in the same IPv6 network as one visitor", async () => {
      for (let i = 0; i < 30; i++) {
         const { status } = await sendLoginCode(createRequestFrom(`2001:db8:0:1::${i}`), `ipv6-${i}@example.com`);
         expect(status).toBe("sent");
      }
      const sameNetwork = createRequestFrom("2001:db8:0:1:ffff:ffff:ffff:ffff");
      const otherNetwork = createRequestFrom("2001:db8:0:2::1");
      expect((await sendLoginCode(sameNetwork, "ipv6-samme@example.com")).status).toBe("limited");
      expect((await sendLoginCode(otherNetwork, "ipv6-annet@example.com")).status).toBe("sent");
   });

   it("does not count codes that could not be sent towards the limit for the email", async () => {
      server.use(http.post("https://api.resend.com/emails/batch", () => HttpResponse.error()));
      onTestFinished(() => server.resetHandlers());
      // Enough to use up both the limit for each IP and the limit across all of them
      for (let i = 0; i < 25; i++) {
         const { status } = await sendLoginCode(createRequestFrom(`192.0.2.${20 + (i % 5)}`), "utfall@example.com");
         expect(status).toBe("failed");
      }
      server.resetHandlers();
      expect((await sendLoginCode(createRequestFrom("192.0.2.20"), "utfall@example.com")).status).toBe("sent");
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
      const printedCode = /\d{8}$/.exec(String(log.mock.lastCall?.[0]))?.[0] ?? "";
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
