/* eslint-disable @typescript-eslint/unbound-method -- the original methods are called with the right "this" below */
import http from "node:http";
import net from "node:net";

import { azuriteAccount, getAzuriteEndpoint } from "./azuriteConfig.mjs";

// Loaded into the app server when the user tests the app from another device, see CLAUDE.md. Never use it in production.
const { TAILNET_IP } = process.env;
if (!TAILNET_IP) {
   throw new Error("Set TAILNET_IP to the address from `tailscale ip -4`");
}

// Uploads go to Azurite instead of the real account in .env
process.env.AZURE_BLOB_ENDPOINT = getAzuriteEndpoint();
process.env.AZURE_BLOB_NAME = azuriteAccount.name;
process.env.AZURE_BLOB_KEY = azuriteAccount.key;

// The server listens on all networks by default, which would also open the app to e.g. everyone on the same Wi-Fi
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (/** @type {unknown[]} */ ...args) {
   const localArgs = args.map((arg) => (arg === "0.0.0.0" ? TAILNET_IP : arg));
   Reflect.apply(listen, this, localArgs);
   return this;
};

// Tailscale encrypts the traffic, but the browser only sees http and refuses cookies that are Secure
const setHeader = http.ServerResponse.prototype.setHeader;
http.ServerResponse.prototype.setHeader = function (
   /** @type {string} */ name,
   /** @type {number | string | readonly string[]} */ value
) {
   const isCookie = name.toLowerCase() === "set-cookie";
   return setHeader.call(
      this,
      name,
      isCookie ? [value].flat().map((cookie) => String(cookie).replace(/;\s*Secure/i, "")) : value
   );
};
