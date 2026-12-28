import { Form, href, Link, redirect, useNavigation } from "react-router";

import { redeemLoginCode } from "~/.server/db/loginCode";
import { hasPassword } from "~/.server/db/password";
import { getLoginProfile } from "~/.server/services/login";
import { PageLayout } from "~/components/PageLayout";
import { Button } from "~/components/ui/button";
import { FormControl, FormItem, FormLabel, FormMessage, FormProvider } from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Typography } from "~/components/ui/typography";
import { getPendingCode, logIn } from "~/utils/auth.server";
import { CONFLICT_MESSAGE } from "~/utils/loginMessages";
import { codeSchema } from "~/utils/schemas/loginSchema";
import { transformErrorResponse } from "~/utils/validateUtils";

import type { Route } from "./+types/login.code";

export const loader = async ({ request }: Route.LoaderArgs) => {
   const pendingCode = await getPendingCode(request);
   return pendingCode ? { email: pendingCode.email } : redirect("/login");
};

export const action = async ({ request }: Route.ActionArgs) => {
   const pendingCode = await getPendingCode(request);
   if (!pendingCode) {
      return redirect("/login");
   }
   const form = codeSchema.safeParse(await request.formData());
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
      method: "email",
      hasTypedCode: true,
      shouldChoosePassword: pendingCode.shouldChoosePassword || !(await hasPassword(result.email)),
   });
};

export default function LoginCode({ loaderData: { email }, actionData }: Route.ComponentProps) {
   const isSubmitting = useNavigation().formData !== undefined;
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
               <Button type="submit" className="w-full" isLoading={isSubmitting}>
                  Fortsett
               </Button>
            </FormProvider>
         </Form>
         <Button as={Link} to={href("/login")} variant="link" className="w-full">
            Få en ny kode
         </Button>
      </PageLayout>
   );
}
