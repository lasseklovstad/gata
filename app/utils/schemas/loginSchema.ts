import { z } from "zod";
import { zfd } from "zod-form-data";

export const loginIntent = {
   password: "password",
   sendCode: "send-code",
   forgotPassword: "forgot-password",
} as const;

const email = zfd.text(z.string({ required_error: "Fyll inn e-post" }).trim().email("Ugyldig e-post").max(254));

export const loginSchema = zfd.formData(
   z.discriminatedUnion("intent", [
      z.object({
         intent: z.literal(loginIntent.password),
         email,
         password: zfd.text(z.string({ required_error: "Fyll inn passord, eller få en kode på e-post" }).max(200)),
      }),
      z.object({ intent: z.literal(loginIntent.sendCode), email }),
      z.object({ intent: z.literal(loginIntent.forgotPassword), email }),
   ])
);

export const codeSchema = zfd.formData({
   code: zfd.text(
      z
         .string({ required_error: "Fyll inn koden" })
         .transform((code) => code.replace(/\s/g, ""))
         .pipe(z.string().regex(/^\d{6}$/, "Koden består av 6 siffer"))
   ),
});

export const PASSWORD_MIN_LENGTH = 10;

export const newPasswordSchema = zfd.formData({
   password: zfd.text(
      z
         .string({ required_error: "Fyll inn passord" })
         .min(PASSWORD_MIN_LENGTH, `Passordet må ha minst ${PASSWORD_MIN_LENGTH} tegn`)
         .max(200, "Passordet er for langt")
   ),
});
