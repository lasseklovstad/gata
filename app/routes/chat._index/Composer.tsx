import { captureException } from "@sentry/react-router";
import { ImagePlus, Send, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRevalidator } from "react-router";

import type { ChatMessage } from "~/.server/db/chat";
import { TextareaWithAutocomplete } from "~/components/messages/TextareaWithAutocomplete";
import { Button } from "~/components/ui/button";
import { Typography } from "~/components/ui/typography";
import { appendUploadedFiles, fetchTokens, uploadMediaFile } from "~/utils/file.client";

import { splitMedia } from "./media";
import { postToChat } from "./postToChat";
import { getQuote } from "./quote";

type Props = {
   usersWithSubscription: { id: string; name: string; picture: string }[];
   replyTo: ChatMessage | undefined;
   setReplyTo: Dispatch<SetStateAction<ChatMessage | undefined>>;
};

type Attachment = { file: File; previewUrl: string };

const upload = async (files: File[]) => {
   if (files.length === 0) return [];
   const tokens = await fetchTokens({ numberOfFiles: files.length, chat: true });
   return await Promise.all(files.map((file, index) => uploadMediaFile(file, tokens[index])));
};

export const Composer = ({ usersWithSubscription, replyTo, setReplyTo }: Props) => {
   const { revalidate } = useRevalidator();
   const fileInputRef = useRef<HTMLInputElement>(null);
   const formRef = useRef<HTMLFormElement>(null);
   const [text, setText] = useState("");
   const [attachments, setAttachments] = useState<Attachment[]>([]);
   const [isUploading, setIsUploading] = useState(false);
   const [errorMessage, setErrorMessage] = useState<string>();
   const isEmpty = !text.trim() && attachments.length === 0;

   const replyToId = replyTo?.id;
   useEffect(
      function writeReply() {
         if (replyToId !== undefined) {
            formRef.current?.querySelector("textarea")?.focus();
         }
      },
      [replyToId]
   );

   useLayoutEffect(
      function growWithText() {
         const textarea = formRef.current?.querySelector("textarea");
         if (!textarea) return;
         // Reset first, so it also shrinks. Not every browser supports field-sizing in CSS.
         textarea.style.height = "auto";
         textarea.style.height = `${textarea.scrollHeight}px`;
         // At the max height a new last line would be below the visible part
         if (textarea.selectionEnd === textarea.value.length) textarea.scrollTop = textarea.scrollHeight;
      },
      [text]
   );

   const attach = (files: Iterable<File>) => {
      const { media, others } = splitMedia(files);
      setErrorMessage(
         others.length > 0
            ? `Du kan bare legge til bilder og videoer, ikke ${others.map(({ name }) => name).join(", ")}.`
            : undefined
      );
      const added = media.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
      setAttachments((current) => [...current, ...added]);
   };

   const remove = (attachment: Attachment) => {
      URL.revokeObjectURL(attachment.previewUrl);
      setAttachments((current) => current.filter((a) => a !== attachment));
   };

   const send = async () => {
      if (isEmpty || isUploading) return;
      const formData = new FormData();
      setErrorMessage(undefined);
      setIsUploading(true);
      try {
         appendUploadedFiles(formData, await upload(attachments.map(({ file }) => file)));
      } catch (error) {
         captureException(error);
         // Everything stays in the form, so they can try again
         setErrorMessage("Kunne ikke laste opp bildene. Prøv igjen.");
         return;
      } finally {
         setIsUploading(false);
      }
      formData.set("intent", "createMessage");
      formData.set("message", text);
      if (replyToId !== undefined) {
         formData.set("replyToId", String(replyToId));
      }
      // Emptied right away, so they can write the next message while this one is sent.
      // What was added during the upload belongs to the next one.
      setText("");
      setAttachments((current) => current.filter((attachment) => !attachments.includes(attachment)));
      setReplyTo((current) => (current?.id === replyToId ? undefined : current));
      try {
         await postToChat(formData);
      } catch (error) {
         captureException(error);
         // Put back in front of what they have written since, so they can try again
         setText((current) => (text && current ? `${text}\n${current}` : text || current));
         setAttachments((current) => [...attachments, ...current]);
         setReplyTo((current) => current ?? replyTo);
         setErrorMessage("Kunne ikke sende meldingen. Prøv igjen.");
         return;
      }
      attachments.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
      // In case the live connection is down
      await revalidate();
   };

   return (
      <form
         ref={formRef}
         className="border-t bg-background px-2 py-2 md:px-4"
         onSubmit={(event) => {
            event.preventDefault();
            void send();
         }}
      >
         {replyTo ? (
            <div className="flex items-center gap-2 pb-2 pl-2">
               <div className="min-w-0 grow border-l-4 border-primary pl-2 text-sm">
                  <div className="font-medium">Svarer {replyTo.user.name}</div>
                  <div className="truncate text-muted-foreground">
                     {getQuote(replyTo.message, replyTo.images.length)}
                  </div>
               </div>
               <Button type="button" variant="ghost" size="icon" onClick={() => setReplyTo(undefined)}>
                  <X />
                  <span className="sr-only">Avbryt svar</span>
               </Button>
            </div>
         ) : null}
         {attachments.length > 0 ? (
            <ul aria-label="Valgte bilder" className="flex gap-2 overflow-x-auto pb-2 pt-2">
               {attachments.map((attachment) => (
                  <li key={attachment.previewUrl} className="relative shrink-0">
                     {attachment.file.type.startsWith("video/") ? (
                        <video className="size-20 rounded-xl bg-muted object-cover" src={attachment.previewUrl} muted />
                     ) : (
                        <img className="size-20 rounded-xl bg-muted object-cover" src={attachment.previewUrl} alt="" />
                     )}
                     <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="absolute -right-1 -top-2 size-7 rounded-full border"
                        disabled={isUploading}
                        onClick={() => remove(attachment)}
                     >
                        <X className="size-4" />
                        <span className="sr-only">Fjern {attachment.file.name}</span>
                     </Button>
                  </li>
               ))}
            </ul>
         ) : null}
         {errorMessage ? (
            <Typography role="alert" className="pb-2 text-sm text-destructive">
               {errorMessage}
            </Typography>
         ) : null}
         <div className="flex items-end gap-1">
            <input
               ref={fileInputRef}
               type="file"
               aria-label="Velg bilder"
               className="hidden"
               accept="image/*,video/*"
               multiple
               onChange={(event) => {
                  attach(event.target.files ?? []);
                  event.target.value = "";
               }}
            />
            <Button
               type="button"
               variant="ghost"
               size="icon"
               className="rounded-full text-primary"
               disabled={isUploading}
               onClick={() => fileInputRef.current?.click()}
            >
               <ImagePlus />
               <span className="sr-only">Legg til bilder</span>
            </Button>
            <div className="min-w-0 grow">
               <TextareaWithAutocomplete
                  value={text}
                  setValue={setText}
                  usersWithSubscription={usersWithSubscription}
                  optionsPlacement="above"
                  onEnter={() => {
                     // Phones have no shift to make a new line with
                     if (window.matchMedia("(pointer: coarse)").matches) return false;
                     void send();
                     return true;
                  }}
                  inputProps={{
                     "aria-label": "Melding",
                     placeholder: "Melding",
                     rows: 1,
                     readOnly: isUploading,
                     className:
                        "min-h-10 max-h-40 resize-none rounded-[1.25rem] border-0 bg-gray-200 dark:bg-muted focus-visible:ring-offset-0",
                     onPaste: (event) => {
                        const { files, types } = event.clipboardData;
                        // Excel and Word add a picture of the text that is copied
                        if (files.length > 0 && !types.includes("text/plain")) {
                           event.preventDefault();
                           attach(files);
                        }
                     },
                  }}
               />
            </div>
            <Button
               type="submit"
               variant="ghost"
               size="icon"
               className="rounded-full text-primary"
               disabled={isEmpty}
               isLoading={isUploading}
            >
               <Send />
               <span className="sr-only">Send</span>
            </Button>
         </div>
      </form>
   );
};
