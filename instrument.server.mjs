import * as Sentry from "@sentry/react-router";

// Passwords and login codes must never be sent to Sentry
/**
 * @template {Sentry.Event} T
 * @param {T} event
 */
const removeLoginData = (event) => {
   if (event.request?.url?.includes("/login")) {
      delete event.request.data;
   }
   return event;
};

Sentry.init({
   dsn: process.env.SENTRY_DSN,
   // Adds request headers and IP for users, for more info visit:
   // https://docs.sentry.io/platforms/javascript/guides/react-router/configuration/options/#sendDefaultPii
   sendDefaultPii: true,
   environment: process.env.NODE_ENV,
   beforeSend: removeLoginData,
   beforeSendTransaction: removeLoginData,
   release: process.env.COMMIT_SHA,
});
