import { useEffect, useId, useRef, useState } from "react";
import type { Area } from "react-easy-crop";
import { href, Link, useFetcher } from "react-router";

import type { User } from "~/.server/db/user";
import type { action } from "~/root";
import { useDialog } from "~/utils/dialogUtils";
import { fetchTokens } from "~/utils/file.client";
import { uploadNewBlob } from "~/utils/file.utils";
import { changeTheme, useTheme, type Theme } from "~/utils/theme";

import { UserForm } from "./UserForm";
import { AvatarUser } from "../AvatarUser";
import getCroppedImg from "./cropImage";
import { Button } from "../ui/button";
import { Dialog, DialogFooter, DialogHeading } from "../ui/dialog";
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuLabel,
   DropdownMenuRadioGroup,
   DropdownMenuRadioItem,
   DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { FormProvider } from "../ui/form";

type UserMenuProps = {
   roleText: string;
   isAuthenticated: boolean;
   loggedInUser: User | undefined;
};

const themeOptions: { value: Theme; label: string }[] = [
   { value: "system", label: "System" },
   { value: "light", label: "Lys" },
   { value: "dark", label: "Mørk" },
];

export const UserMenu = ({ roleText, isAuthenticated, loggedInUser }: UserMenuProps) => {
   const editProfileDialog = useDialog({ defaultOpen: false });
   const fetcher = useFetcher<typeof action>();
   const theme = useTheme();
   const formRef = useRef<HTMLFormElement>(null);
   const themeLabelId = useId();
   const [picture, setPicture] = useState<string>();
   const [crop, setCrop] = useState({ x: 0, y: 0 });
   const [zoom, setZoom] = useState(1);
   const [area, setArea] = useState<Area>();
   const [formKey, setFormKey] = useState(0);

   const closeEditDialog = editProfileDialog.close;
   useEffect(() => {
      if (fetcher.data?.ok && fetcher.state === "idle") {
         closeEditDialog();
         formRef.current?.reset();
      }
   }, [closeEditDialog, fetcher.data, fetcher.state]);

   const handleReset = () => {
      editProfileDialog.close();
      setPicture(undefined);
      setArea(undefined);
      setZoom(1);
      setCrop({ x: 0, y: 0 });
      // The switches keep their own state, which a form reset doesn't change
      setFormKey((key) => key + 1);
   };

   const handleSubmit = async (formData: FormData) => {
      if (!loggedInUser) return;
      // An empty file when no image is chosen
      const originalImageFile = formData.get("picture") as File | null;
      if (originalImageFile?.size && area) {
         const croppedImage = await getCroppedImg(URL.createObjectURL(originalImageFile), area);
         if (!croppedImage) {
            throw new Error("Could not crop image");
         }
         const tokens = await fetchTokens({ numberOfFiles: 2, userId: loggedInUser.id });
         await uploadNewBlob(croppedImage, { token: tokens[0].token, id: tokens[0].id });
         await uploadNewBlob(originalImageFile, {
            token: tokens[1].token,
            id: tokens[1].id,
         });
         formData.set("picture", tokens[0].url);
         formData.set("originalPicture", tokens[1].url);
      }
      formData.set("intent", "updateProfile");
      await fetcher.submit(formData, { method: "PUT" });
   };

   return (
      <>
         {isAuthenticated && (
            <>
               <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                     <Button aria-label="Åpne meny" variant="header" size="icon">
                        <AvatarUser className="size-10" user={loggedInUser} />
                     </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                     {loggedInUser ? (
                        <DropdownMenuItem asChild>
                           <Link to={href("/member/:memberId", { memberId: loggedInUser.id })}>Min side</Link>
                        </DropdownMenuItem>
                     ) : null}
                     {loggedInUser ? (
                        <DropdownMenuItem onClick={editProfileDialog.open}>Rediger profil</DropdownMenuItem>
                     ) : null}
                     <DropdownMenuItem asChild>
                        <Link to={href("/login/password")}>Endre passord</Link>
                     </DropdownMenuItem>
                     <DropdownMenuItem asChild>
                        <Link to="/logout">Logg ut</Link>
                     </DropdownMenuItem>
                     <DropdownMenuItem asChild>
                        <Link to="/privacy">Privacy</Link>
                     </DropdownMenuItem>
                     <DropdownMenuLabel id={themeLabelId}>Tema</DropdownMenuLabel>
                     <DropdownMenuRadioGroup
                        aria-labelledby={themeLabelId}
                        value={theme}
                        onValueChange={(value) => void changeTheme(value as Theme)}
                     >
                        {themeOptions.map(({ value, label }) => (
                           <DropdownMenuRadioItem key={value} value={value}>
                              {label}
                           </DropdownMenuRadioItem>
                        ))}
                     </DropdownMenuRadioGroup>
                     <DropdownMenuLabel>Rolle: {roleText}</DropdownMenuLabel>
                  </DropdownMenuContent>
               </DropdownMenu>
            </>
         )}
         {!isAuthenticated && (
            <Button variant="header" as={Link} to={href("/login")}>
               Logg inn
            </Button>
         )}
         {loggedInUser ? (
            <Dialog ref={editProfileDialog.dialogRef}>
               <fetcher.Form
                  ref={formRef}
                  onReset={handleReset}
                  onSubmit={(e) => {
                     e.preventDefault();
                     void handleSubmit(new FormData(e.currentTarget));
                  }}
               >
                  <DialogHeading>Rediger profil</DialogHeading>
                  <FormProvider errors={fetcher.data && "errors" in fetcher.data ? fetcher.data.errors : undefined}>
                     <UserForm
                        key={formKey}
                        user={loggedInUser}
                        crop={crop}
                        picture={picture}
                        setCrop={setCrop}
                        setPicture={setPicture}
                        setZoom={setZoom}
                        zoom={zoom}
                        setArea={setArea}
                     />
                  </FormProvider>

                  <DialogFooter>
                     <Button type="submit">Lagre</Button>
                     <Button type="reset" variant="ghost" onClick={editProfileDialog.close}>
                        Avbryt
                     </Button>
                  </DialogFooter>
               </fetcher.Form>
            </Dialog>
         ) : null}
      </>
   );
};
