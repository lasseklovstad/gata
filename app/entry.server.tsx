import { createReadableStreamFromReadable } from "@react-router/node";
import * as Sentry from "@sentry/react-router";
import { renderToPipeableStream } from "react-dom/server";
import { isRouteErrorResponse, ServerRouter, type HandleErrorFunction, type ServerRouterProps } from "react-router";

import { startReminderSchedule } from "./.server/services/reminderSchedule";
import { getEnv, init } from "./utils/env.server";
import { ServerThemeContext } from "./utils/theme";
import { getTheme } from "./utils/theme.server";

init();
global.ENV = getEnv();

if (process.env.SEND_REMINDERS === "true") {
   startReminderSchedule();
}

type HandleRequestArgs = Parameters<ReturnType<typeof Sentry.createSentryHandleRequest>>;

const handleRequest = async (...args: HandleRequestArgs) => {
   const theme = await getTheme(args[0]);
   const ThemedServerRouter = (props: ServerRouterProps) => (
      <ServerThemeContext value={theme}>
         <ServerRouter {...props} />
      </ServerThemeContext>
   );
   return Sentry.createSentryHandleRequest({
      ServerRouter: ThemedServerRouter,
      renderToPipeableStream,
      createReadableStreamFromReadable,
   })(...args);
};

export default handleRequest;

const reportError = Sentry.createSentryHandleError({
   // TEMPORARY: surface uncaught server errors (e.g. the flaky 500 on the
   // likeMessage action) in CI stdout. Revert to false once the stack is captured.
   logErrors: true,
});

export const handleError: HandleErrorFunction = (error, args) => {
   // Bots send e.g. POST to pages without an action. The 405 response is correct, and reporting it hides real errors.
   if (isRouteErrorResponse(error) && error.status === 405) {
      return;
   }
   return reportError(error, args);
};
