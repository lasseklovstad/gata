import { afterEach, describe, expect, it, vi } from "vitest";

import { createLoginCode, isLoginCodeUsed, redeemLoginCode } from "./loginCode";

const getWrongCode = (code: string) => (code === "00000000" ? "00000001" : "00000000");

afterEach(() => {
   vi.useRealTimers();
});

describe("createLoginCode", () => {
   it("gives eight digits, so repeated guessing with new codes takes too long", async () => {
      expect((await createLoginCode("kari@example.com")).code).toMatch(/^\d{8}$/);
   });
});

describe("isLoginCodeUsed", () => {
   it("is only true after the right code is typed", async () => {
      const { id, code } = await createLoginCode("kari@example.com");
      await redeemLoginCode(id, getWrongCode(code));
      expect(await isLoginCodeUsed(id)).toBe(false);
      await redeemLoginCode(id, code);
      expect(await isLoginCodeUsed(id)).toBe(true);
   });

   it("does not mistake an expired code for a used one when someone else asks for a code", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const { id } = await createLoginCode("kari@example.com");
      vi.setSystemTime(Date.now() + 59 * 60 * 1000);
      await createLoginCode("ola@example.com");
      expect(await isLoginCodeUsed(id)).toBe(false);
   });
});

describe("redeemLoginCode", () => {
   it("gives the email the code was sent to, but only once", async () => {
      const { id, code } = await createLoginCode("Kari@Example.com");
      expect(await redeemLoginCode(id, code)).toEqual({ status: "ok", email: "kari@example.com" });
      expect(await redeemLoginCode(id, code)).toEqual({ status: "expired" });
   });

   it("accepts the right code after a typo", async () => {
      const { id, code } = await createLoginCode("kari@example.com");
      expect(await redeemLoginCode(id, getWrongCode(code))).toEqual({ status: "wrong" });
      expect((await redeemLoginCode(id, code)).status).toBe("ok");
   });

   it("rejects the right code after five wrong attempts", async () => {
      const { id, code } = await createLoginCode("kari@example.com");
      for (let i = 0; i < 5; i++) {
         expect((await redeemLoginCode(id, getWrongCode(code))).status).toBe("wrong");
      }
      expect((await redeemLoginCode(id, code)).status).toBe("expired");
   });

   it("rejects a code that is more than ten minutes old", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const { id, code } = await createLoginCode("kari@example.com");
      vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1);
      expect((await redeemLoginCode(id, code)).status).toBe("expired");
   });

   it("rejects a code that was sent to someone else", async () => {
      const kari = await createLoginCode("kari@example.com");
      let ola = await createLoginCode("ola@example.com");
      while (ola.code === kari.code) ola = await createLoginCode("ola@example.com");
      expect((await redeemLoginCode(kari.id, ola.code)).status).toBe("wrong");
   });
});
