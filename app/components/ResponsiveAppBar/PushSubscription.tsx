import { Bell } from "lucide-react";

import { usePushSubscriptionContext } from "../PushSubscriptionContext";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { FormControl, FormDescription, FormItem, FormLabel } from "../ui/form";
import { Switch } from "../ui/switch";

export const PushSubscription = () => {
   const { isOn, isSubscribing, subscribe, unsubscribe } = usePushSubscriptionContext();

   return (
      <>
         <FormItem name="pushSubscription" className="border p-2 flex justify-between items-center rounded">
            <div>
               <FormLabel className="flex gap-2 items-center">
                  <Bell /> Pushnotifikasjoner på denne enheten
               </FormLabel>
               <FormDescription>
                  Gjelder hele Gata, f.eks. endringer i arrangementer du deltar på og nye meldinger
               </FormDescription>
            </div>
            <FormControl
               render={(props) => (
                  <Switch
                     {...props}
                     checked={isOn ?? false}
                     disabled={isSubscribing}
                     onCheckedChange={(checked) => {
                        if (checked) {
                           void subscribe();
                        } else {
                           void unsubscribe();
                        }
                     }}
                  />
               )}
            />
         </FormItem>
         <PushSubscriptionError />
      </>
   );
};

export const PushSubscriptionError = () => {
   const { error } = usePushSubscriptionContext();
   if (!error) return null;
   return (
      <Alert variant="warning">
         <AlertTitle>Kunne ikke skru på notifikasjoner</AlertTitle>
         <AlertDescription>{error}</AlertDescription>
      </Alert>
   );
};
