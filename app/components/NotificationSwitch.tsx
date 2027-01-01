import { Bell } from "lucide-react";
import { useFetcher } from "react-router";

import { usePushSubscriptionContext } from "./PushSubscriptionContext";
import { PushSubscription } from "./ResponsiveAppBar/PushSubscription";
import { FormControl, FormDescription, FormItem, FormLabel } from "./ui/form";
import { Switch } from "./ui/switch";

type Props = {
   isSubscribed: boolean;
   label?: string;
   description: string;
};

/** Notifications about one page. The action of the page must handle the intent "updateSubscribed" */
export const NotificationSwitch = ({ isSubscribed, label = "Notifikasjoner", description }: Props) => {
   const { subscription } = usePushSubscriptionContext();
   const fetcher = useFetcher();

   const saveSubscribed = (subscribed: boolean) =>
      void fetcher.submit(
         {
            intent: "updateSubscribed",
            // Like a checkbox, it is left out when off
            ...(subscribed ? { subscribed: "on" } : {}),
         },
         { method: "PUT" }
      );

   if (!subscription) {
      return <PushSubscription />;
   }
   return (
      <FormItem name="subscribed">
         <div className="p-1 flex justify-between items-center w-fit gap-2">
            <FormLabel className="flex gap-2 items-center">
               <Bell /> {label}
            </FormLabel>
            <FormControl
               render={(props) => <Switch {...props} defaultChecked={isSubscribed} onCheckedChange={saveSubscribed} />}
            />
         </div>
         <FormDescription>{description}</FormDescription>
      </FormItem>
   );
};
