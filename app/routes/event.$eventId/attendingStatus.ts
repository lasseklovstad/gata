import type { EventParticipant } from "~/.server/db/gataEvent";

export const getAttendingStatus = (participant: EventParticipant | undefined) => {
   if (typeof participant?.isParticipating !== "boolean") return undefined;
   return participant.isParticipating ? "going" : "notGoing";
};
