import { z } from "zod";
import { zfd } from "zod-form-data";

export const maxReasonLength = 200;

export const eventSchema = zfd.formData({
   title: zfd.text(
      z.string().trim().min(1, {
         message: "Tittel kan ikke være tom",
      })
   ),
   description: zfd.text(z.string().default("")),
   startDate: zfd.text(z.string().date().optional()),
   startTime: zfd.text(
      z
         .string()
         .regex(/\d{2}:\d{2}/)
         .optional()
   ),
   visibility: zfd.text(z.enum(["everyone", "event-organizers"])),
});

export type EventSchema = z.infer<typeof eventSchema>;

export const createEventMessageSchema = zfd.formData({
   message: zfd.text(
      z.string().trim().min(1, {
         message: "Melding kan ikke være tom",
      })
   ),
});

export const newEventMessageReplySchema = zfd.formData({
   messageId: zfd.text(z.coerce.number()),
   reply: zfd.text(
      z.string().trim().min(1, {
         message: "Melding kan ikke være tom",
      })
   ),
});

const likeTypes = ["thumbsUp", "thumbsDown", "heart", "party", "cry", "angry", "haha"] as const;

export const likeMessageSchema = zfd.formData({
   messageId: zfd.text(z.coerce.number()),
   type: z.enum(likeTypes),
});

export const likeImageSchema = zfd.formData({
   cloudId: zfd.text(z.string().trim().min(1)),
   type: z.enum(likeTypes),
});

export const updateSubscribedSchema = zfd.formData({
   subscribed: zfd.checkbox(),
});
