import { data, Form, href, Link, redirect, useNavigation } from "react-router";

import { isLoginCodeUsed, redeemLoginCode } from "~/.server/db/loginCode";
import { hasPassword } from "~/.server/db/password";
import { getLoginProfile, sendLoginCode } from "~/.server/services/login";
import { PageLayout } from "~/components/PageLayout";
import { Button } from "~/components/ui/button";
import { FormControl, FormItem, FormLabel, FormMessage, FormProvider } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Typography } from "~/components/ui/typography";
import { getPendingCode, getUserSession, logIn, serializePendingCode } from "~/utils/auth.server";
import { CONFLICT_MESSAGE, SEND_CODE_ERRORS } from "~/utils/loginMessages";
import { codeSchema } from "~/utils/schemas/loginSchema";
import { transformErrorResponse } from "~/utils/validateUtils";

import type { Route } from "./+types/login.code";

const intents = { logIn: "log-in", resend: "resend" };

export const loader = async ({ request }: Route.LoaderArgs) => {
   const pendingCode = await getPendingCode(request);
   if (!pendingCode) {
      return redirect("/login");
   }
   return {
      email: (await isLoginCodeUsed(pendingCode.id)) ? undefined : pendingCode.email,
      // The login page is only for those who are logged out. The others need the code to change their password.
      startOverPath: (await getUserSession(request)) ? href("/login/password") : href("/login"),
   };
};

export const action = async ({ request }: Route.ActionArgs) => {
   const pendingCode = await getPendingCode(request);
   if (!pendingCode) {
      return redirect("/login");
   }
   const formData = await request.formData();

   if (formData.get("intent") === intents.resend) {
      if (await isLoginCodeUsed(pendingCode.id)) {
         // The page now tells that the code is used, and no longer shows the email
         return null;
      }
      const code = await sendLoginCode(request, pendingCode.email);
      if (code.status !== "sent") {
         return { message: SEND_CODE_ERRORS[code.status] };
      }
      return data(
         { isResent: true },
         { headers: { "Set-Cookie": await serializePendingCode({ ...pendingCode, id: code.id }) } }
      );
   }

   const form = codeSchema.safeParse(formData);
   if (!form.success) {
      return transformErrorResponse(form.error);
   }
   const result = await redeemLoginCode(pendingCode.id, form.data.code);
   if (result.status === "expired") {
      return { message: "Koden virker ikke lenger. Be om en ny kode." };
   }
   if (result.status === "wrong") {
      return { message: "Feil kode. Sjekk at du bruker koden fra den nyeste e-posten." };
   }
   const profile = await getLoginProfile(result.email);
   if (profile === "conflict") {
      return { message: CONFLICT_MESSAGE };
   }
   return logIn(request, profile, {
      hasTypedCode: true,
      shouldChoosePassword: pendingCode.shouldChoosePassword || !(await hasPassword(result.email)),
   });
};

export default function LoginCode({ loaderData: { email, startOverPath }, actionData }: Route.ComponentProps) {
   const submittingIntent = useNavigation().formData?.get("intent");

   if (!email) {
      return (
         <PageLayout className="max-w-md mx-auto w-full space-y-6">
            <Typography variant="h1">Koden er brukt</Typography>
            <p role="alert" className="text-sm font-medium text-destructive">
               {actionData && "message" in actionData ? actionData.message : "Start på nytt for å få en ny kode."}
            </p>
            <Button as={Link} to={startOverPath} variant="link" className="w-full">
               Start på nytt
            </Button>
         </PageLayout>
      );
   }

   return (
      <PageLayout className="max-w-md mx-auto w-full space-y-6">
         <Typography variant="h1">Skriv inn koden</Typography>
         <Typography>
            Vi har sendt en kode til <strong>{email}</strong>. Finner du den ikke, så sjekk søppelposten.
         </Typography>
         <Form method="POST">
            <FormProvider errors={actionData && "errors" in actionData ? actionData.errors : undefined}>
               <FormItem name="code">
                  <FormLabel>Kode</FormLabel>
                  <FormControl
                     render={(props) => (
                        <Input
                           {...props}
                           inputMode="numeric"
                           autoComplete="one-time-code"
                           className="text-2xl tracking-widest"
                        />
                     )}
                  />
                  <FormMessage />
               </FormItem>
               {actionData && "message" in actionData && (
                  <p role="alert" className="text-sm font-medium text-destructive">
                     {actionData.message}
                  </p>
               )}
               {actionData && "isResent" in actionData && (
                  <p role="status" className="text-sm font-medium">
                     Vi har sendt en ny kode. Den gamle virker ikke lenger.
                  </p>
               )}
               <Button
                  type="submit"
                  name="intent"
                  value={intents.logIn}
                  className="w-full"
                  isLoading={submittingIntent === intents.logIn}
               >
                  Fortsett
               </Button>
            </FormProvider>
         </Form>
         <Form method="POST">
            <Button
               type="submit"
               name="intent"
               value={intents.resend}
               variant="link"
               className="w-full"
               isLoading={submittingIntent === intents.resend}
            >
               Få en ny kode
            </Button>
         </Form>
      </PageLayout>
   );
}
