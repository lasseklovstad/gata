import type { ChatMessage } from "~/.server/db/chat";
import { formatDateTime, getDateInNorway } from "~/utils/date.utils";

const PAUSE_MS = 60 * 60 * 1000;

export type GroupedMessage = {
   message: ChatMessage;
   /** Shown above the message when it's the first in a while */
   timeLabel: string | undefined;
   isFirstInGroup: boolean;
   isLastInGroup: boolean;
};

/**
 * Messages in a row from the same person are shown together
 * @param today yyyy-MM-dd
 */
export const groupMessages = (messages: ChatMessage[], today: string): GroupedMessage[] => {
   const startsNewPart = messages.map((message, index) => {
      const previous = messages.at(index - 1);
      return index === 0 || !previous || message.dateTime.valueOf() - previous.dateTime.valueOf() > PAUSE_MS;
   });
   const isFirstInGroup = messages.map(
      (message, index) => startsNewPart[index] || messages[index - 1].userId !== message.userId
   );
   return messages.map((message, index) => ({
      message,
      timeLabel: startsNewPart[index] ? formatTime(message.dateTime, today) : undefined,
      isFirstInGroup: isFirstInGroup[index],
      isLastInGroup: isFirstInGroup.at(index + 1) ?? true,
   }));
};

const formatTime = (dateTime: Date, today: string) => {
   const [date, time] = formatDateTime(dateTime).split(" ");
   return getDateInNorway(dateTime) === today ? `I dag ${time}` : `${date} ${time}`;
};
