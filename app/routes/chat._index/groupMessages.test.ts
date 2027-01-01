import { expect, it } from "vitest";

import type { ChatMessage } from "~/.server/db/chat";

import { groupMessages } from "./groupMessages";

const message = (userId: string, dateTime: string) => ({ userId, dateTime: new Date(dateTime) }) as ChatMessage;

it("groups messages in a row from the same person, until there is a long pause", () => {
   const grouped = groupMessages(
      [
         message("kari", "2027-01-01T22:10:00Z"),
         message("kari", "2027-01-01T22:20:00Z"),
         message("ola", "2027-01-01T22:30:00Z"),
         message("ola", "2027-01-02T07:30:00Z"),
      ],
      "2027-01-02"
   );

   expect(grouped.map(({ isFirstInGroup, isLastInGroup }) => [isFirstInGroup, isLastInGroup])).toEqual([
      [true, false],
      [false, true],
      [true, true],
      [true, true],
   ]);
   expect(grouped.map(({ timeLabel }) => timeLabel)).toEqual(["01.01.2027 23:10", undefined, undefined, "I dag 08:30"]);
});
