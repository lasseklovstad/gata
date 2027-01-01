import { z } from "zod";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Resend can refuse a whole batch because of one invalid address */
export const isValidEmail = (email: string) => z.string().email().safeParse(email).success;

/** For text written by users, so it can't add links or other content to the emails we send */
export const escapeHtml = (text: string) =>
   text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
