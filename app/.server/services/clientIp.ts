import { BlockList, isIP } from "node:net";

// From https://www.cloudflare.com/ips/. If one is missing, its visitors share limits, but nobody can fake their IP.
const CLOUDFLARE_RANGES = [
   "173.245.48.0/20",
   "103.21.244.0/22",
   "103.22.200.0/22",
   "103.31.4.0/22",
   "141.101.64.0/18",
   "108.162.192.0/18",
   "190.93.240.0/20",
   "188.114.96.0/20",
   "197.234.240.0/22",
   "198.41.128.0/17",
   "162.158.0.0/15",
   "104.16.0.0/13",
   "104.24.0.0/14",
   "172.64.0.0/13",
   "131.0.72.0/22",
   "2400:cb00::/32",
   "2606:4700::/32",
   "2803:f800::/32",
   "2405:b500::/32",
   "2405:8100::/32",
   "2a06:98c0::/29",
   "2c0f:f248::/32",
];

const getFamily = (ip: string) => (isIP(ip) === 6 ? "ipv6" : "ipv4");

const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
   const [address, prefix] = range.split("/");
   cloudflare.addSubnet(address, Number(prefix), getFamily(address));
}

/**
 * The domain goes through Cloudflare, which puts the visitor's IP in CF-Connecting-IP. The app can also be
 * reached directly on fly.dev, where anyone can send that header, so it's only used for requests from Cloudflare.
 * @returns null when not running on Fly
 */
export const getClientIp = (request: Request) => {
   // Set by Fly's proxy, which overwrites any value the client sends
   const connectingIp = request.headers.get("Fly-Client-IP");
   if (!connectingIp || !isIP(connectingIp) || !cloudflare.check(connectingIp, getFamily(connectingIp))) {
      return connectingIp;
   }
   return request.headers.get("CF-Connecting-IP") ?? connectingIp;
};

/**
 * Use this instead of the IP for limits. An IPv6 connection usually gets a whole /64 network, so the visitor can
 * switch between more addresses than any limit can keep up with.
 * @returns the first 64 bits of an IPv6 address, or the whole IPv4 address
 */
export const getClientNetwork = (request: Request) => {
   const ip = getClientIp(request);
   if (!ip || isIP(ip) !== 6) {
      return ip;
   }
   // URL writes the address in its shortest form, so the same network always gives the same text
   const [start, end = ""] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
   const startGroups = start.split(":").filter(Boolean);
   const endGroups = end.split(":").filter(Boolean);
   const zeros = Array<string>(8 - startGroups.length - endGroups.length).fill("0");
   return `${[...startGroups, ...zeros, ...endGroups].slice(0, 4).join(":")}::/64`;
};
