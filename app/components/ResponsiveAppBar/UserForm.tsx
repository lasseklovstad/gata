import { History, Mail, MessageCircle } from "lucide-react";
import type { Area, Point } from "react-easy-crop";
import Cropper from "react-easy-crop";

import type { User } from "~/.server/db/user";
import { isMember } from "~/utils/roleUtils";

import { PushSubscription } from "./PushSubscription";
import { FormControl, FormDescription, FormItem, FormLabel, FormMessage } from "../ui/form";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";

type Props = {
   user: User;
   crop: Point;
   setCrop: (crop: Point) => void;
   zoom: number;
   setZoom: (zoom: number) => void;
   setArea: (area: Area) => void;
   picture: string | undefined;
   setPicture: (value: string | undefined) => void;
};

export const UserForm = ({ user, crop, picture, setCrop, setPicture, setZoom, zoom, setArea }: Props) => {
   return (
      <>
         <FormItem name="name">
            <FormLabel>Navn</FormLabel>
            <FormControl render={(props) => <Input {...props} defaultValue={user.name} autoComplete="off" />} />
            <FormMessage />
         </FormItem>
         <FormItem name="picture">
            <FormLabel>Last opp nytt bilde</FormLabel>
            <FormControl
               render={(props) => (
                  <Input
                     {...props}
                     className="w-fit"
                     type="file"
                     name="picture"
                     accept="image/*"
                     onChange={(e) => {
                        if (e.target.files?.length) {
                           setPicture(URL.createObjectURL(e.target.files[0]));
                        } else {
                           setPicture(undefined);
                        }
                     }}
                  />
               )}
            />
            <FormMessage />
            <FormDescription>Bilder som lastes her er kun synlig for oss i Gata</FormDescription>
         </FormItem>

         {picture ? (
            <div className="relative w-[200px] h-[200px]">
               <Cropper
                  image={picture}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  cropShape="round"
                  maxZoom={10}
                  zoomSpeed={0.3}
                  onCropComplete={(area, areaPx) => setArea(areaPx)}
               />
            </div>
         ) : null}

         <FormItem name="emailSubscription" className="border p-2 flex justify-between items-center rounded">
            <div>
               <FormLabel className="flex gap-2 items-center">
                  <Mail /> E-post
               </FormLabel>
               <FormDescription>
                  Få tilsendt e-post hvis en bruker velger å publisere en nyhet eller nytt dokument, og om nye
                  arrangement hvis du ikke har push notifikasjoner
               </FormDescription>
            </div>
            <FormControl render={(props) => <Switch {...props} defaultChecked={user.subscribe} />} />
         </FormItem>
         <PushSubscription />
         <FormItem name="memoryNotifications" className="border p-2 flex justify-between items-center rounded">
            <div>
               <FormLabel className="flex gap-2 items-center">
                  <History /> Minner
               </FormLabel>
               <FormDescription>
                  Få push notifikasjon om bilder fra arrangementer du deltok på samme dag tidligere år, høyst to ganger
                  i året
               </FormDescription>
            </div>
            <FormControl render={(props) => <Switch {...props} defaultChecked={user.memoryNotifications} />} />
         </FormItem>
         {isMember(user) ? (
            <FormItem name="chatSubscription" className="border p-2 flex justify-between items-center rounded">
               <div>
                  <FormLabel className="flex gap-2 items-center">
                     <MessageCircle /> Notifikasjoner fra praten
                  </FormLabel>
                  <FormDescription>
                     Krever pushnotifikasjoner. Du får fortsatt beskjed når noen tagger deg, selv om du skrur av
                  </FormDescription>
               </div>
               <FormControl render={(props) => <Switch {...props} defaultChecked={!user.chatUnsubscribed} />} />
            </FormItem>
         ) : null}
      </>
   );
};
