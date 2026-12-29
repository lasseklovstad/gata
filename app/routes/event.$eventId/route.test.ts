import { expect, it } from "vitest";

import { getEventParticipant, insertEvent } from "~/.server/db/gataEvent";
import { insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { action } from "./route";

const answer = async (eventId: number, fields: { status: "going" | "notGoing"; reason?: string }) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: "kari", email: "kari@example.com", name: "kari", photo: undefined });
   const request = new Request(`http://localhost/event/${eventId}`, {
      method: "PUT",
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
      body: new URLSearchParams({ intent: "updateParticipating", subscribed: "on", ...fields }),
   });
   return action({ request, params: { eventId: String(eventId) } } as Parameters<typeof action>[0]);
};

it("saves the reason with a 'Kan ikke' answer and clears it when the answer changes to 'Skal'", async () => {
   await insertOrUpdateExternalUser({ id: "kari", email: "kari@example.com", name: "kari", photo: undefined });
   const userId = await insertUser("kari", RoleName.Member);
   const eventId = await insertEvent({ title: "Hyttetur", description: "", createdBy: userId });

   await answer(eventId, { status: "notGoing", reason: "  Er på ferie " });
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: false,
      notAttendingReason: "Er på ferie",
   });

   // The form still contains the reason when the select changes
   await answer(eventId, { status: "going", reason: "Er på ferie" });
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: true,
      notAttendingReason: null,
   });
});
