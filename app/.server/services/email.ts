type Email = {
   to: string;
   subject: string;
   html: string;
};

const FROM = "Hesten Blå <hesten.bla@gataersamla.no>";
const BATCH_URL = "https://api.resend.com/emails/batch";
const MAX_BATCH_SIZE = 100;

/**
 * Sends each email separately, so recipients never see each other's address.
 * Stops at the first batch that fails.
 * @param idempotencyKey makes it safe to send the same emails again within a day, since Resend ignores those it has
 * already accepted
 * @returns whether Resend accepted all the emails
 */
export const sendEmails = async (emails: Email[], idempotencyKey?: string): Promise<boolean> => {
   for (let i = 0; i < emails.length; i += MAX_BATCH_SIZE) {
      const batch = emails.slice(i, i + MAX_BATCH_SIZE).map((email) => ({ from: FROM, ...email }));
      try {
         const response = await fetch(BATCH_URL, {
            method: "POST",
            headers: {
               "Content-Type": "application/json",
               Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
               // Resend rejects requests without a User-Agent
               "User-Agent": "email-client/1.0",
               ...(idempotencyKey ? { "Idempotency-Key": `${idempotencyKey}/${i}` } : {}),
            },
            body: JSON.stringify(batch),
            // Whoever triggered the email is waiting for the response
            signal: AbortSignal.timeout(10_000),
         });
         if (!response.ok) {
            console.error("Error sending email:", response.status, await response.text());
            return false;
         }
      } catch (error) {
         console.error("Network error sending email:", error);
         return false;
      }
   }
   return true;
};
