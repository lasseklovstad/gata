import { describe, expect, it } from "vitest";

import { setPassword } from "~/.server/db/password";
import { action as choosePasswordAction } from "~/routes/login.password";

import { getUserSession, logIn } from "./auth.server";

/** Keeps cookies between requests, like a browser */
class Browser {
   private cookies = new Map<string, string>();

   createRequest(path = "/", body?: Record<string, string>) {
      const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
      return new Request(`http://localhost${path}`, {
         headers: { Cookie: cookie },
         ...(body && { method: "POST", body: new URLSearchParams(body) }),
      });
   }

   saveCookies(response: Response) {
      for (const cookie of response.headers.getSetCookie()) {
         const [name, ...value] = cookie.split(";")[0].split("=");
         this.cookies.set(name, value.join("="));
      }
   }

   async logIn(email: string) {
      const profile = { id: `email|${email}`, email, name: undefined, photo: undefined };
      this.saveCookies(await logIn(this.createRequest(), profile, { hasTypedCode: true }));
   }

   async choosePassword(email: string, password: string) {
      const request = this.createRequest("/login/password", { intent: "save", email, password });
      const response = await choosePasswordAction({ request } as Parameters<typeof choosePasswordAction>[0]);
      if (!(response instanceof Response)) {
         throw new Error("The password was not saved");
      }
      this.saveCookies(response);
   }

   async getLoggedInEmail() {
      return (await getUserSession(this.createRequest()))?.email;
   }
}

describe("choosing a new password", () => {
   it("logs out other browsers, but not the one that chose it", async () => {
      await setPassword("kari@example.com", "gammelt passord");
      const own = new Browser();
      const intruder = new Browser();
      await own.logIn("Kari@example.com");
      await intruder.logIn("Kari@example.com");
      expect(await intruder.getLoggedInEmail()).toBe("Kari@example.com");

      await own.choosePassword("kari@example.com", "et helt nytt passord");

      expect(await intruder.getLoggedInEmail()).toBeUndefined();
      expect(await own.getLoggedInEmail()).toBe("Kari@example.com");
   });

   it("does not log out others", async () => {
      const kari = new Browser();
      const ola = new Browser();
      await kari.logIn("kari@example.com");
      await ola.logIn("ola@example.com");

      await kari.choosePassword("kari@example.com", "et helt nytt passord");

      expect(await ola.getLoggedInEmail()).toBe("ola@example.com");
   });
});
