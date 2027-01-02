import { expect, it } from "vitest";

import type { ChatMessage, ChatReader } from "~/.server/db/chat";

import { getLastReadBy, getReadBy } from "./readReceipts";

const messages = [
   { id: 10, userId: "kari" },
   { id: 20, userId: "kari" },
   { id: 30, userId: "ola" },
] as ChatMessage[];

const reader = (id: string, lastReadMessageId: number): ChatReader => ({
   id,
   name: id,
   picture: "",
   lastReadMessageId,
});

// 25 is a message that isn't in the list, for example in an event
const readers = [reader("ola", 30), reader("per", 25), reader("siri", 10), reader("nils", 5)];

it("counts everyone who has come as far as the message, except the one who wrote it", () => {
   expect(messages.map((message) => getReadBy(message, readers).map(({ id }) => id))).toEqual([
      ["ola", "per", "siri"],
      ["ola", "per"],
      [],
   ]);
});

it("places each reader at the last message they have read, unless they wrote it", () => {
   expect(
      messages.map((message, index) => getLastReadBy(message, messages.at(index + 1), readers).map(({ id }) => id))
   ).toEqual([["siri"], ["per"], []]);
});
