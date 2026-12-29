import { describe, expect, it } from "vitest";

import { getClientIp } from "./clientIp";

const getIp = (headers: Record<string, string>) => getClientIp(new Request("http://localhost/login", { headers }));

describe("getClientIp", () => {
   it.each(["172.67.134.177", "2606:4700:3035::ac43:86b1"])(
      "finds the visitor behind Cloudflare's address %s",
      (cloudflareIp) => {
         expect(getIp({ "Fly-Client-IP": cloudflareIp, "CF-Connecting-IP": "192.0.2.1" })).toBe("192.0.2.1");
      }
   );

   it.each(["198.51.100.1", "2001:db8::1"])("ignores a faked Cloudflare header sent directly to Fly from %s", (ip) => {
      expect(getIp({ "Fly-Client-IP": ip, "CF-Connecting-IP": "192.0.2.1" })).toBe(ip);
   });
});
