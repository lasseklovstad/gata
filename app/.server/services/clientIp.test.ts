import { describe, expect, it } from "vitest";

import { getClientIp, getClientNetwork } from "./clientIp";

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

describe("getClientNetwork", () => {
   it.each([
      ["192.0.2.1", "192.0.2.1"],
      ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
      ["2001:0DB8:0001:0002::1", "2001:db8:1:2::/64"],
      ["2001:db8::1", "2001:db8:0:0::/64"],
      ["2001:db8::2:0:0:0:1", "2001:db8:0:2::/64"],
      ["::1", "0:0:0:0::/64"],
   ])("shortens %s to %s", (ip, network) => {
      const request = new Request("http://localhost/login", { headers: { "Fly-Client-IP": ip } });
      expect(getClientNetwork(request)).toBe(network);
   });
});
