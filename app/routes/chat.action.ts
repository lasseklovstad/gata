import { captureException } from "@sentry/react-router";
import { z } from "zod";
import { zfd } from "zod-form-data";

import { notifyChatLike, notifyNewChatMessage } from "~/.server/data-layer/chat";
import { getChatMessageAuthorId, insertChatMessage, markChatAsRead } from "~/.server/db/chat";
import { deleteMessageLike, insertMessageLike } from "~/.server/db/gataEvent";
import { toCloudinaryImage, uploadedFileSchema } from "~/routes/event.$eventId.images/uploadFilesAction";
import { getRequiredUser } from "~/utils/auth.server";
import { emitter } from "~/utils/events/emitter.server";
import { badRequest } from "~/utils/responseUtils";
import { RoleName } from "~/utils/roleUtils";
import { likeMessageSchema } from "~/utils/schemas/eventSchema";

import type { Route } from "./+types/chat.action";

const newMessageSchema = zfd.formData({
   message: zfd.text(z.string().trim().default("")),
   replyToId: zfd.text(z.coerce.number().optional()),
   files: zfd.repeatable(z.array(uploadedFileSchema)),
});

const markAsReadSchema = zfd.formData({ messageId: zfd.text(z.coerce.number().int()) });

const requireChatMessage = async (messageId: number) => {
   const authorId = await getChatMessageAuthorId(messageId);
   if (!authorId) {
      throw badRequest("Meldingen finnes ikke i praten");
   }
   return authorId;
};

/** Not on the page itself, since `postToChat` would then get the whole page back */
export const action = async ({ request }: Route.ActionArgs) => {
   const loggedInUser = await getRequiredUser(request, [RoleName.Member]);
   const formData = await request.formData();
   const intent = formData.get("intent");

   const updateOpenPages = () => emitter.emit("chat");

   if (intent === "createMessage") {
      const { message, replyToId, files } = newMessageSchema.parse(formData);
      if (!message && files.length === 0) {
         throw badRequest("Meldingen kan ikke være tom");
      }
      const replyToUserId = replyToId === undefined ? undefined : await requireChatMessage(replyToId);
      const id = insertChatMessage({
         userId: loggedInUser.id,
         message,
         replyToId,
         images: files.map(toCloudinaryImage),
      });
      updateOpenPages();
      // Not awaited, since a slow push service would make it look like the message wasn't sent
      notifyNewChatMessage(loggedInUser, { id, message, numberOfImages: files.length, replyToUserId }).catch(
         captureException
      );
      return { ok: true };
   }
   if (intent === "likeMessage") {
      const { messageId, type } = likeMessageSchema.parse(formData);
      const authorId = await requireChatMessage(messageId);
      if (request.method === "POST") {
         await insertMessageLike(loggedInUser.id, messageId, type);
         updateOpenPages();
         notifyChatLike(loggedInUser, authorId, messageId, type).catch(captureException);
      } else {
         await deleteMessageLike(loggedInUser.id, messageId);
         updateOpenPages();
      }
      return { ok: true };
   }
   if (intent === "markAsRead") {
      const { messageId } = markAsReadSchema.parse(formData);
      await requireChatMessage(messageId);
      if (await markChatAsRead(loggedInUser.id, messageId)) {
         updateOpenPages();
      }
      return { ok: true };
   }
   throw badRequest("Ugyldig intent");
};
