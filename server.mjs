import { createRequestHandler } from "@react-router/express";
import compression from "compression";
import express from "express";
import morgan from "morgan";
import closeWithGrace from 'close-with-grace';

const viteDevServer =
   process.env.NODE_ENV === "production"
      ? undefined
      : await import("vite").then((vite) =>
         vite.createServer({
            server: { middlewareMode: true },
         })
      );

const remixHandler = createRequestHandler({
   build: viteDevServer
      ? () => viteDevServer.ssrLoadModule("virtual:react-router/server-build")
      : await import("./build/server/index.js"),
});

const app = express();

app.use(compression());

// http://expressjs.com/en/advanced/best-practice-security.html#at-a-minimum-disable-x-powered-by-header
app.disable("x-powered-by");

// handle asset requests
if (viteDevServer) {
   app.use(viteDevServer.middlewares);
} else {
   // Vite fingerprints its assets so we can cache forever.
   // Source maps are for Sentry only, never serve them. They're deleted after upload, but only
   // when SENTRY_AUTH_TOKEN is set, so builds without a token still have them on disk.
   app.use("/assets", (req, res, next) => (req.path.endsWith(".map") ? res.sendStatus(404) : next()));
   // fallthrough: false makes a missing asset (e.g. a deleted .map file) a plain 404 instead of an app page.
   app.use("/assets", express.static("build/client/assets", { immutable: true, maxAge: "1y", fallthrough: false }));
}

// Everything else (like favicon.ico) is cached for an hour. You may want to be
// more aggressive with this caching.
app.use(express.static("build/client", { maxAge: "1h" }));

app.use(morgan("tiny"));

// handle SSR requests
app.all("*", remixHandler);

const server = app.listen(Number(process.env.PORT || 3000), "0.0.0.0", () => console.log(`Express server listening at http://localhost:3000`));

closeWithGrace(async ({ err }) => {
   await new Promise((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve('ok')))
   })
   if (err) {
      console.error(err)
   }
})


