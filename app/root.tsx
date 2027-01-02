import "react-day-picker/dist/style.css";
import "./tailwind.css";

import os from "os";
import path from "path";

import { createFsFileStorage } from "@remix-run/file-storage/fs";
import { type FileUpload, parseFormData } from "@remix-run/form-data-parser";
import * as Sentry from "@sentry/react-router";
import type { ComponentProps } from "react";
import { useEffect } from "react";
import type { LinksFunction, MetaFunction } from "react-router";
import {
   Link,
   Links,
   Meta,
   Outlet,
   Scripts,
   ScrollRestoration,
   isRouteErrorResponse,
   useLoaderData,
   useMatches,
   useRevalidator,
   useRouteLoaderData,
} from "react-router";
import { z } from "zod";

import type { Route } from "./+types/root";
import { getNumberOfUnreadChatMessages } from "./.server/db/chat";
import { getPushEndpoints } from "./.server/db/pushSubscriptions";
import {
   getOptionalUserFromExternalUserId,
   getUserByName,
   updateExternalUserLastSeen,
   updateUser,
} from "./.server/db/user";
import { AskForPushDialog } from "./components/AskForPushDialog";
import { PushSubscriptionProvider } from "./components/PushSubscriptionContext";
import { ResponsiveAppBar } from "./components/ResponsiveAppBar/ResponsiveAppBar";
import { Button } from "./components/ui/button";
import { Typography } from "./components/ui/typography";
import { cn } from "./utils";
import { getRequiredUser, getUserSession } from "./utils/auth.server";
import { getEnv } from "./utils/env.server";
import { badRequest } from "./utils/responseUtils";
import { isMember } from "./utils/roleUtils";
import { profileSchema } from "./utils/schemas/profileSchema";
import { useTheme, type Theme } from "./utils/theme";
import { usePullToRefresh } from "./utils/usePullToRefresh";
import { useRevalidateOnFocus } from "./utils/useRevalidateOnFocus";
import { transformErrorResponse } from "./utils/validateUtils";

export const meta: MetaFunction = () => {
   return [
      {
         title: "Gata",
      },
   ];
};

export const links: LinksFunction = () => {
   return [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com" },
      {
         rel: "stylesheet",
         href: "https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,300;1,400;1,500;1,600;1,700;1,800&display=swap",
      },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "shortcut icon", href: "/favicon.ico" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", href: "/favicon-96x96.png", sizes: "96x96" },
   ];
};

type DocumentProps = {
   children: React.ReactNode;
   theme: Theme;
   env?: Record<string, string | undefined>;
};

const Document = ({ children, theme, env = {} }: DocumentProps) => {
   return (
      <html lang="no" data-theme={theme}>
         <head>
            <meta charSet="utf-8" />
            <meta name="theme-color" content="#000000" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <meta name="description" content="Nettside for gata" />
            <meta name="apple-mobile-web-app-title" content="Gata" />
            <Meta />
            <Links />
         </head>
         <body>
            {children}
            <script
               dangerouslySetInnerHTML={{
                  __html: `window.ENV = ${JSON.stringify(env)}`,
               }}
            />
            <ScrollRestoration />
            <Scripts />
         </body>
      </html>
   );
};

export function Layout({ children }: ComponentProps<never>) {
   const data = useLoaderData<typeof loader | null>();
   const theme = useTheme();
   usePullToRefresh();
   return (
      <Document env={data?.ENV} theme={theme}>
         {children}
      </Document>
   );
}

export const loader = async ({ request }: Route.LoaderArgs) => {
   const sessionUser = await getUserSession(request);
   if (sessionUser) {
      // Record activity here rather than on login: the 400-day session cookie
      // means actual logins are rare, so this is what keeps "Sist aktiv" fresh.
      await updateExternalUserLastSeen(sessionUser.id);
   }
   const loggedInUser = sessionUser
      ? (await getOptionalUserFromExternalUserId(sessionUser.id)) || undefined
      : undefined;
   if (loggedInUser) {
      Sentry.setUser({ id: loggedInUser.id });
   }

   return {
      sessionUser,
      loggedInUser,
      unreadChatMessages:
         loggedInUser && isMember(loggedInUser)
            ? await getNumberOfUnreadChatMessages(loggedInUser.id, loggedInUser.chatLastReadMessageId)
            : 0,
      pushEndpoints: loggedInUser ? await getPushEndpoints(loggedInUser.id) : [],
      ENV: getEnv(),
   };
};

export const action = async ({ request }: Route.ActionArgs) => {
   const loggedInUser = await getRequiredUser(request);

   const formData = await parseFormData(
      request,
      {
         maxFileSize: 20 * 1024 * 1024,
      },
      createTempUploadHandler("profile-pictures")
   );

   const intent = formData.get("intent");

   if (intent === "updateProfile") {
      const formResult = await profileSchema
         .superRefine(async (profile, ctx) => {
            const existingUser = await getUserByName(profile.name);
            if (existingUser && loggedInUser.id !== existingUser.id) {
               ctx.addIssue({
                  path: ["name"],
                  code: z.ZodIssueCode.custom,
                  message: "Du kan ikke ha samme navn som en annen bruker",
               });
               return z.NEVER;
            }
            return profile;
         })
         .safeParseAsync(formData);
      if (!formResult.success) {
         return transformErrorResponse(formResult.error);
      }
      const form = formResult.data;
      // The switch is only shown to members
      const chatUnsubscribed = isMember(loggedInUser) ? !form.chatSubscription : undefined;
      if (form.picture) {
         await updateUser(loggedInUser.id, {
            name: form.name,
            picture: form.picture,
            originalPicture: form.originalPicture,
            subscribe: form.emailSubscription,
            memoryNotifications: form.memoryNotifications,
            chatUnsubscribed,
         });
      } else {
         await updateUser(loggedInUser.id, {
            name: form.name,
            subscribe: form.emailSubscription,
            memoryNotifications: form.memoryNotifications,
            chatUnsubscribed,
         });
      }
      return { ok: true };
   }

   throw badRequest("Invalid intent");
};

export type RouteHandle = { isFullHeight?: boolean };

export default function App({
   loaderData: { sessionUser, loggedInUser, unreadChatMessages, pushEndpoints, ENV },
}: Route.ComponentProps) {
   useRevalidateOnFocus();
   // Like the chat, which scrolls inside the page
   const isFullHeight = useMatches().some(({ handle }) => (handle as RouteHandle | undefined)?.isFullHeight);

   const userId = loggedInUser?.id;
   useEffect(() => {
      // Only the id, so Sentry doesn't get names or emails. Cleared on logout.
      Sentry.setUser(userId ? { id: userId } : null);
   }, [userId]);

   return (
      <PushSubscriptionProvider pwaPublicKey={ENV.PWA_PUBLIC_KEY} pushEndpoints={pushEndpoints}>
         {userId ? <AskForPushDialog /> : null}
         <div className={cn("flex flex-col", isFullHeight ? "h-dvh" : "min-h-lvh")}>
            <ResponsiveAppBar
               isLoggedIn={!!sessionUser}
               loggedInUser={loggedInUser}
               unreadChatMessages={unreadChatMessages}
            />
            <main className={cn("max-w-[1000px] w-full me-auto ms-auto", isFullHeight ? "grow min-h-0" : "mb-8 px-4")}>
               <Outlet />
            </main>
            <footer
               className={cn(
                  "p-4 flex gap-4 max-w-[1000px] w-full ms-auto me-auto mt-auto items-center flex-wrap",
                  isFullHeight && "hidden"
               )}
            >
               <Button variant="link" as={Link} to="/privacy">
                  Privacy
               </Button>
               <Button variant="link" as={Link} to="/about">
                  About
               </Button>
               <Typography variant="smallText">Versjon: {ENV.COMMIT_SHA?.slice(0, 7)}</Typography>
            </footer>
         </div>
      </PushSubscriptionProvider>
   );
}

function createTempUploadHandler(prefix: string) {
   const directory = path.join(os.tmpdir(), prefix);
   const fileStorage = createFsFileStorage(directory);

   async function uploadHandler(fileUpload: FileUpload) {
      if (fileUpload.fieldName === "picture" && fileUpload.type.startsWith("image/")) {
         const key = new Date().getTime().toString(36);
         await fileStorage.set(key, fileUpload);
         return fileStorage.get(key);
      }

      // Ignore any files we don't recognize the name of...
   }
   return uploadHandler;
}

export const useRootLoader = () => {
   return useRouteLoaderData<typeof loader>("root");
};

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
   useEffect(() => {
      console.log(JSON.stringify(error));
   }, [error]);

   if (isRouteErrorResponse(error)) {
      return (
         <div>
            <Typography variant="h1">
               {error.status} {error.statusText}
            </Typography>
            <Typography>{error.data}</Typography>
         </div>
      );
   } else if (isNetworkError(error)) {
      // Still report it, so we can see whether these go down
      Sentry.captureException(error);
      return <NetworkErrorMessage />;
   } else if (error instanceof Error) {
      // you only want to capture non 404-errors that reach the boundary
      Sentry.captureException(error);
      return (
         <div>
            <Typography variant="h1">Error</Typography>
            <Typography>{error.message}</Typography>
            <Typography>The stack trace is:</Typography>
            <Typography as="pre">{error.stack}</Typography>
         </div>
      );
   } else {
      return <Typography variant="h1">Unknown Error</Typography>;
   }
}

// fetch() rejects with a TypeError when the request never reaches the server, e.g. when iOS
// suspends the app or the phone has a bad connection. The message differs between browsers.
function isNetworkError(error: unknown) {
   return (
      error instanceof TypeError &&
      /Load failed|Failed to fetch|NetworkError when attempting to fetch resource/.test(error.message)
   );
}

function NetworkErrorMessage() {
   const { revalidate, state } = useRevalidator();
   return (
      <div className="flex flex-col items-start gap-4 p-4">
         <Typography variant="h1">Fikk ikke kontakt med serveren</Typography>
         <Typography>Sjekk internettforbindelsen din og prøv igjen.</Typography>
         <Button onClick={() => void revalidate()} isLoading={state === "loading"}>
            Prøv igjen
         </Button>
      </div>
   );
}
