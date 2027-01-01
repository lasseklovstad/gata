import "dotenv/config";

import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";

import { azuriteAccount, getAzuriteEndpoint } from "./azuriteConfig.mjs";

// Started by Playwright, and when the user tests the app, so files can be uploaded without an Azure account. Needs Docker, since installing
// Azurite from npm changes which versions the app itself gets.
const IMAGE = "mcr.microsoft.com/azure-storage/azurite:3.35.0";

const endpoint = getAzuriteEndpoint();
const { host, port } = new URL(endpoint);
const container = `gata-azurite-${port}`;

// Files are kept on disk, since the database of earlier runs refers to them
const directory = path.resolve("data/azurite");
mkdirSync(directory, { recursive: true });

// Left behind if an earlier run was killed
execFileSync("docker", ["rm", "--force", container], { stdio: "ignore" });
const azurite = spawn(
   "docker",
   [
      ...["run", "--rm", "--init", "--name", container, "--publish", `${host}:10000`],
      // Otherwise root owns the files
      ...["--user", `${process.getuid?.()}:${process.getgid?.()}`, "--volume", `${directory}:/data`],
      ...[IMAGE, "azurite-blob", "--blobHost", "0.0.0.0", "--location", "/data"],
      ...["--silent", "--skipApiVersionCheck", "--disableTelemetry"],
   ],
   { stdio: "inherit" }
);
azurite.on("exit", (code) => process.exit(code ?? 1));
for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) {
   process.on(signal, () => azurite.kill(signal));
}

const isListening = () =>
   fetch(endpoint).then(
      () => true,
      () => false
   );
while (!(await isListening())) {
   await setTimeout(100);
}

const client = new BlobServiceClient(endpoint, new StorageSharedKeyCredential(azuriteAccount.name, azuriteAccount.key));
// The browser uploads directly to the storage
await client.setProperties({
   cors: [
      {
         allowedOrigins: "*",
         allowedMethods: "GET,PUT",
         allowedHeaders: "*",
         exposedHeaders: "*",
         maxAgeInSeconds: 3600,
      },
   ],
});
// The app uses "gata" in production builds
for (const name of ["gata-local", "gata"]) {
   await client.getContainerClient(name).createIfNotExists({ access: "container" });
}
