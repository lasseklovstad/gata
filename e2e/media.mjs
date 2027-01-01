import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { pipeline } from "node:stream/promises";

// Loaded into the app server when the user tests the app, see CLAUDE.md. Never use it in production.
// Browsers upload pictures straight to Azure, which needs a real account. This saves them on disk instead.
// The Azurite in e2e only listens on this machine, so a phone can't upload to it.
const DIRECTORY = "data/e2e-media";
const MAX_FILES = 100;

mkdirSync(DIRECTORY, { recursive: true });

/** Only these can be uploaded, so no one can choose where the files are saved */
const issuedIds = new Set();

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse<any>} res
 */
const handle = async (req, res) => {
   const url = new URL(req.url ?? "/", "http://localhost");
   if (url.pathname === "/api/sas-token") {
      const numberOfFiles = Math.min(Number(url.searchParams.get("numberOfFiles")), MAX_FILES);
      const tokens = Array.from({ length: numberOfFiles }, () => {
         const id = crypto.randomUUID();
         issuedIds.add(id);
         return { id, token: `/e2e-media/${id}`, url: `/e2e-media/${id}` };
      });
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(tokens));
      return;
   }
   const id = /^\/e2e-media\/([0-9a-f-]{36})$/.exec(url.pathname)?.[1];
   const file = `${DIRECTORY}/${id}`;
   if (id && req.method === "PUT" && issuedIds.delete(id)) {
      writeFileSync(`${file}.type`, req.headers["content-type"] ?? "application/octet-stream");
      await pipeline(req, createWriteStream(file));
      res.statusCode = 201;
      res.end();
   } else if (id && req.method === "GET" && existsSync(file)) {
      res.setHeader("Content-Type", readFileSync(`${file}.type`, "utf8"));
      await pipeline(createReadStream(file), res);
   } else {
      res.statusCode = 404;
      res.end();
   }
};

// eslint-disable-next-line @typescript-eslint/unbound-method -- it's called with the right "this" below
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (/** @type {string} */ event, /** @type {unknown[]} */ ...args) {
   const [req, res] = args;
   if (
      event === "request" &&
      req instanceof http.IncomingMessage &&
      res instanceof http.ServerResponse &&
      /^\/(api\/sas-token|e2e-media\/)/.test(req.url ?? "")
   ) {
      handle(req, res).catch((/** @type {unknown} */ error) => {
         console.error(error);
         res.destroy();
      });
      return true;
   }
   return /** @type {boolean} */ (Reflect.apply(emit, this, [event, ...args]));
};
