import { Form, redirect, useNavigation } from "react-router";

import { setPassword } from "~/.server/db/password";
import { sendLoginCode } from "~/.server/services/login";
import { PageLayout } from "~/components/PageLayout";
import { Button } from "~/components/ui/button";
import { FormControl, FormDescription, FormItem, FormLabel, FormMessage, FormProvider } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Typography } from "~/components/ui/typography";
import {
   finishChoosingPassword,
   getRecentlyVerifiedEmail,
   getUserSession,
   redirectToCodePage,
} from "~/utils/auth.server";
import { SEND_CODE_ERRORS } from "~/utils/loginMessages";
import { newPasswordSchema, PASSWORD_MIN_LENGTH } from "~/utils/schemas/loginSchema";
import { transformErrorResponse } from "~/utils/validateUtils";

import type { Route } from "./+types/login.password";

const intents = { save: "save", skip: "skip", sendCode: "send-code" };

export const loader = async ({ request }: Route.LoaderArgs) => {
   const user = await getUserSession(request);
   if (!user) {
      return redirect("/login");
   }
   const verifiedEmail = await getRecentlyVerifiedEmail(request);
   return { email: verifiedEmail ?? user.email, isVerified: verifiedEmail !== undefined };
};

export const action = async ({ request }: Route.ActionArgs) => {
   const user = await getUserSession(request);
   if (!user) {
      return redirect("/login");
   }
   const formData = await request.formData();
   const intent = formData.get("intent");

   if (intent === intents.skip) {
      return finishChoosingPassword(request, user.email);
   }
   if (intent === intents.sendCode) {
      const code = await sendLoginCode(request, user.email);
      return code.status === "sent"
         ? redirectToCodePage({ id: code.id, email: user.email, shouldChoosePassword: true })
         : { message: SEND_CODE_ERRORS[code.status] };
   }

   const verifiedEmail = await getRecentlyVerifiedEmail(request);
   if (!verifiedEmail) {
      return { message: "Det har gått for lang tid. Be om en ny kode for å velge passord." };
   }
   // Another tab can have logged in with a different email after this form was opened.
   // Must come before the other validation, since any response updates the email in the form.
   if (formData.get("email") !== verifiedEmail) {
      return { message: `Passordet ble ikke lagret, fordi du nå er logget inn som ${verifiedEmail}.` };
   }
   const form = newPasswordSchema.safeParse(formData);
   if (!form.success) {
      return transformErrorResponse(form.error);
   }
   await setPassword(verifiedEmail, form.data.password);
   return finishChoosingPassword(request, verifiedEmail);
};

export default function ChoosePassword({ loaderData: { email, isVerified }, actionData }: Route.ComponentProps) {
   const isSubmitting = useNavigation().formData !== undefined;
   const message = actionData && "message" in actionData && (
      <p role="alert" className="text-sm font-medium text-destructive">
         {actionData.message}
      </p>
   );

   if (!isVerified) {
      return (
         <PageLayout className="max-w-md mx-auto w-full space-y-6">
            <Typography variant="h1">Endre passord</Typography>
            <Typography>
               Vi sender en kode til <strong>{email}</strong>, så vi vet at det er deg.
            </Typography>
            {message}
            <Form method="POST">
               <Button type="submit" name="intent" value={intents.sendCode} className="w-full" isLoading={isSubmitting}>
                  Send meg en kode
               </Button>
            </Form>
         </PageLayout>
      );
   }

   return (
      <PageLayout className="max-w-md mx-auto w-full space-y-6">
         <Typography variant="h1">Velg passord</Typography>
         <Typography>
            Velg et passord for <strong>{email}</strong>. Neste gang kan du logge inn med passordet, eller få en ny kode
            på e-post. Andre enheter blir logget ut.
         </Typography>
         {/* The key clears the password if another tab logs in with a different email, since it was meant for the first one */}
         <Form method="POST" key={email}>
            {/* Lets password managers save the password for the right email, and the action reject outdated forms */}
            <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
            <FormProvider errors={actionData && "errors" in actionData ? actionData.errors : undefined}>
               <FormItem name="password">
                  <FormLabel>Nytt passord</FormLabel>
                  <FormControl render={(props) => <Input {...props} type="password" autoComplete="new-password" />} />
                  <FormDescription>Minst {PASSWORD_MIN_LENGTH} tegn</FormDescription>
                  <FormMessage />
               </FormItem>
               {message}
               <Button type="submit" name="intent" value={intents.save} className="w-full" isLoading={isSubmitting}>
                  Lagre passord
               </Button>
               <Button type="submit" name="intent" value={intents.skip} variant="ghost" className="w-full">
                  Ikke nå
               </Button>
            </FormProvider>
         </Form>
      </PageLayout>
   );
}
