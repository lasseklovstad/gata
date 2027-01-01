import { describe, expect, it } from "vitest";

import { deleteEvent, getEvent, getEventParticipant, insertEvent, updateOrganizers } from "~/.server/db/gataEvent";
import { insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { action, loader } from "./route";

const logIn = async (name: string) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: name, email: `${name}@example.com`, name, photo: undefined });
   return { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] };
};

const open = async (name: string, eventId: number) => {
   const request = new Request(`http://localhost/event/${eventId}`, { headers: await logIn(name) });
   return loader({ request, params: { eventId: String(eventId) } } as Parameters<typeof loader>[0]);
};

const submit = async (eventId: number, fields: Record<string, string>) => {
   const request = new Request(`http://localhost/event/${eventId}`, {
      method: "PUT",
      headers: await logIn("kari"),
      body: new URLSearchParams(fields),
   });
   return action({ request, params: { eventId: String(eventId) } } as Parameters<typeof action>[0]);
};

const answer = (eventId: number, fields: { status: "going" | "notGoing"; reason?: string }) =>
   submit(eventId, { intent: "updateParticipating", ...fields });

// Like a checkbox, subscribed is left out when off
const setSubscribed = (eventId: number, subscribed: boolean) =>
   submit(eventId, { intent: "updateSubscribed", ...(subscribed ? { subscribed: "on" } : {}) });

const createMemberAndEvent = async () => {
   await insertOrUpdateExternalUser({ id: "kari", email: "kari@example.com", name: "kari", photo: undefined });
   const userId = await insertUser("kari", RoleName.Member);
   const eventId = await insertEvent({ title: "Hyttetur", description: "", createdBy: userId });
   return { userId, eventId };
};

it("saves the reason with a 'Kan ikke' answer and clears it when the answer changes to 'Skal'", async () => {
   const { userId, eventId } = await createMemberAndEvent();

   await answer(eventId, { status: "notGoing", reason: "  Er på ferie " });
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: false,
      notAttendingReason: "Er på ferie",
   });

   await answer(eventId, { status: "going", reason: "Er på ferie" });
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: true,
      notAttendingReason: null,
   });
});

it("keeps the answer and reason when notifications are switched off and on", async () => {
   const { userId, eventId } = await createMemberAndEvent();
   await answer(eventId, { status: "notGoing", reason: "Er på ferie" });

   await setSubscribed(eventId, false);
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: false,
      notAttendingReason: "Er på ferie",
      unsubscribed: true,
   });

   await setSubscribed(eventId, true);
   expect(await getEventParticipant(eventId, userId)).toMatchObject({
      isParticipating: false,
      notAttendingReason: "Er på ferie",
      unsubscribed: false,
   });
});

it("keeps notifications off when an answer is saved", async () => {
   const { userId, eventId } = await createMemberAndEvent();
   await setSubscribed(eventId, false);

   await answer(eventId, { status: "going" });
   expect(await getEventParticipant(eventId, userId)).toMatchObject({ isParticipating: true, unsubscribed: true });
});

it("only opens a hidden event for its organizers", async () => {
   const { userId } = await createMemberAndEvent();
   const eventId = await insertEvent({
      title: "Overraskelse",
      description: "",
      createdBy: userId,
      visibility: "event-organizers",
   });
   await insertOrUpdateExternalUser({ id: "ola", email: "ola@example.com", name: "ola", photo: undefined });
   await insertUser("ola", RoleName.Member);

   expect(await open("kari", eventId)).toMatchObject({ event: { title: "Overraskelse" } });
   await expect(open("ola", eventId)).rejects.toMatchObject({ status: 404 });
});

it("doesn't open a deleted event", async () => {
   const { eventId } = await createMemberAndEvent();
   await deleteEvent(eventId);
   await expect(open("kari", eventId)).rejects.toMatchObject({ status: 404 });
});

describe("end date", () => {
   const update = (eventId: number, dates: { startDate?: string; endDate?: string }) =>
      submit(eventId, { intent: "updateEvent", title: "Hyttetur", visibility: "everyone", ...dates });

   const createOwnEvent = async () => {
      const { userId, eventId } = await createMemberAndEvent();
      await updateOrganizers(eventId, [userId]);
      return eventId;
   };

   it("can be added and removed", async () => {
      const eventId = await createOwnEvent();
      await update(eventId, { startDate: "2027-06-04", endDate: "2027-06-06" });
      expect(await getEvent(eventId)).toMatchObject({ startDate: "2027-06-04", endDate: "2027-06-06" });

      await update(eventId, { startDate: "2027-06-04", endDate: "" });
      expect(await getEvent(eventId)).toMatchObject({ startDate: "2027-06-04", endDate: null });
   });

   it.each([
      ["before the start date", { startDate: "2027-06-04", endDate: "2027-06-03" }],
      ["without a start date", { endDate: "2027-06-04" }],
   ])("is refused %s", async (_, dates) => {
      const eventId = await createOwnEvent();
      expect(await update(eventId, dates)).toMatchObject({ ok: false, errors: [{ path: ["endDate"] }] });
      expect(await getEvent(eventId)).toMatchObject({ startDate: null, endDate: null });
   });
});
