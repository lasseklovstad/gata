import { Mail } from "lucide-react";
import { useFetcher } from "react-router";

import type { User } from "~/.server/db/user";
import { FormControl, FormDescription, FormItem, FormLabel } from "~/components/ui/form";
import { Switch } from "~/components/ui/switch";

import { memberIntent } from "../intent";
import type { action } from "../route";

type Props = {
   user: User;
};

/** The same setting as members have in their own profile */
export const EmailSubscriptionSwitch = ({ user }: Props) => {
   const fetcher = useFetcher<typeof action>();
   const isOn = fetcher.formData ? fetcher.formData.has("emailSubscription") : user.subscribe;

   const save = (checked: boolean) =>
      void fetcher.submit(
         {
            intent: memberIntent.updateEmailSubscription,
            // Like a checkbox, it is left out when off
            ...(checked ? { emailSubscription: "on" } : {}),
         },
         { method: "POST" }
      );

   return (
      <FormItem name="emailSubscription" className="border p-2 flex justify-between items-center rounded">
         <div>
            <FormLabel className="flex gap-2 items-center">
               <Mail /> E-post
            </FormLabel>
            <FormDescription>
               Send e-post til medlemmet om nyheter og dokumenter, og om nye arrangement hvis medlemmet ikke har push
               notifikasjoner. Medlemmet kan selv endre dette i profilen sin.
            </FormDescription>
         </div>
         <FormControl render={(props) => <Switch {...props} checked={isOn} onCheckedChange={save} />} />
      </FormItem>
   );
};
