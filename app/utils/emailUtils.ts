export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** For text written by users, so it can't add links or other content to the emails we send */
export const escapeHtml = (text: string) =>
   text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
