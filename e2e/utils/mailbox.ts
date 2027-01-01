import { readFileSync } from "node:fs";

type Email = { to: string; subject: string; html: string };

/** The emails sent to an address, oldest first */
export const getEmails = (address: string) =>
   readFileSync("e2e-mailbox.jsonl", "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Email)
      .filter(({ to }) => to === address.toLowerCase());

/** The login codes sent to an email, oldest first */
export const getLoginCodes = (email: string) =>
   getEmails(email)
      .map(({ html }) => />(\d{8})</.exec(html)?.[1])
      .filter((code) => code !== undefined);
