import type { ChatMessage, ChatReader } from "~/.server/db/chat";

/** Those who have read the message, without the one who wrote it */
export const getReadBy = (message: ChatMessage, readers: ChatReader[]) =>
   readers.filter(({ id, lastReadMessageId }) => id !== message.userId && lastReadMessageId >= message.id);

/** Each reader is shown only at the last message they have read, and not at their own messages */
export const getLastReadBy = (message: ChatMessage, next: ChatMessage | undefined, readers: ChatReader[]) =>
   getReadBy(message, readers).filter(({ lastReadMessageId }) => !next || lastReadMessageId < next.id);
