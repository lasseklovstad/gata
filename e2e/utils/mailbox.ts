import { readFileSync } from "node:fs";

type Email = { to: string; subject: string; html: string };

/** The login codes sent to an email, oldest first */
export const getLoginCodes = (email: string) =>
   readFileSync("e2e-mailbox.jsonl", "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Email)
      .filter(({ to }) => to === email.toLowerCase())
      .map(({ html }) => />(\d{6})</.exec(html)?.[1])
      .filter((code) => code !== undefined);
