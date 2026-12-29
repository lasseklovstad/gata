import { Form, redirect, useNavigation } from "react-router";

import { checkPassword, getLoginProfile, sendLoginCode } from "~/.server/services/login";
import { PageLayout } from "~/components/PageLayout";
import { Button } from "~/components/ui/button";
import { FormControl, FormItem, FormLabel, FormMessage, FormProvider } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Typography } from "~/components/ui/typography";
import { getUserSession, logIn, redirectToCodePage } from "~/utils/auth.server";
import { CONFLICT_MESSAGE, SEND_CODE_ERRORS } from "~/utils/loginMessages";
import { loginIntent, loginSchema } from "~/utils/schemas/loginSchema";
import { transformErrorResponse } from "~/utils/validateUtils";

import type { Route } from "./+types/login._index";

export const loader = async ({ request }: Route.LoaderArgs) => {
   if (await getUserSession(request)) {
      return redirect("/home");
   }
   return null;
};

export const action = async ({ request }: Route.ActionArgs) => {
   const result = loginSchema.safeParse(await request.formData());
   if (!result.success) {
      return transformErrorResponse(result.error);
   }
   const form = result.data;

   if (form.intent !== loginIntent.password) {
      const code = await sendLoginCode(request, form.email);
      if (code.status !== "sent") {
         return { message: SEND_CODE_ERRORS[code.status] };
      }
      return redirectToCodePage({
         id: code.id,
         email: form.email,
         shouldChoosePassword: form.intent === loginIntent.forgotPassword,
      });
   }

   const status = await checkPassword(request, form.email, form.password);
   if (status === "limited") {
      return { message: "For mange forsøk. Vent litt, eller få en kode på e-post." };
   }
   if (status === "wrong") {
      // The same message for everyone, so it doesn't reveal who has an account
      return {
         message:
            "Feil e-post eller passord. Har du ikke logget inn etter at vi byttet innlogging? Få en kode på e-post, så kan du velge et nytt passord.",
      };
   }
   const profile = await getLoginProfile(form.email);
   if (profile === "conflict") {
      return { message: CONFLICT_MESSAGE };
   }
   return logIn(request, profile);
};

export default function Login({ actionData }: Route.ComponentProps) {
   const navigation = useNavigation();
   const submittingIntent = navigation.formData?.get("intent");
   const message = actionData && "message" in actionData ? actionData.message : undefined;

   return (
      <PageLayout className="max-w-md mx-auto w-full space-y-6">
         <Typography variant="h1">Logg inn</Typography>
         <Form method="POST" noValidate>
            <FormProvider errors={actionData && "errors" in actionData ? actionData.errors : undefined}>
               <FormItem name="email">
                  <FormLabel>E-post</FormLabel>
                  <FormControl render={(props) => <Input {...props} type="email" autoComplete="username" />} />
                  <FormMessage />
               </FormItem>
               <FormItem name="password">
                  <FormLabel>Passord</FormLabel>
                  <FormControl
                     render={(props) => <Input {...props} type="password" autoComplete="current-password" />}
                  />
                  <FormMessage />
               </FormItem>
               {message && (
                  <p role="alert" className="text-sm font-medium text-destructive">
                     {message}
                  </p>
               )}
               <Button
                  type="submit"
                  name="intent"
                  value={loginIntent.password}
                  className="w-full"
                  isLoading={submittingIntent === loginIntent.password}
               >
                  Logg inn
               </Button>
               <Button
                  type="submit"
                  name="intent"
                  value={loginIntent.sendCode}
                  variant="secondary"
                  className="w-full"
                  isLoading={submittingIntent === loginIntent.sendCode}
               >
                  Send meg en kode
               </Button>
               <Button
                  type="submit"
                  name="intent"
                  value={loginIntent.forgotPassword}
                  variant="link"
                  className="w-full"
                  isLoading={submittingIntent === loginIntent.forgotPassword}
               >
                  Glemt passord?
               </Button>
            </FormProvider>
         </Form>
      </PageLayout>
   );
}
