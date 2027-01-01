import { expect, it } from "vitest";

import { deleteEvent, insertEvent } from "~/.server/db/gataEvent";
import { insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { loader } from "./route";

const load = (eventId: number, headers?: HeadersInit) => {
   const request = new Request(`http://localhost/event/${eventId}/calendar`, { headers });
   return loader({ request, params: { eventId: String(eventId) } } as Parameters<typeof loader>[0]);
};

const createEvent = async (values: Partial<Parameters<typeof insertEvent>[0]>) => {
   await insertOrUpdateExternalUser({ id: "kari", email: "kari@example.com", name: "kari", photo: undefined });
   const userId = await insertUser("kari", RoleName.Member);
   return insertEvent({ title: "Hyttetur", description: "", createdBy: userId, ...values });
};

const loadAs = async (name: string, eventId: number) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: name, email: `${name}@example.com`, name, photo: undefined });
   return load(eventId, { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] });
};

const download = async (values: Partial<Parameters<typeof insertEvent>[0]>) => {
   const eventId = await createEvent(values);
   const response = await loadAs("kari", eventId);
   const file = await response.text();
   return { eventId, file, lines: file.replaceAll("\r\n ", "").split("\r\n") };
};

it("has the title, description and a link to the event", async () => {
   const { eventId, lines } = await download({
      title: "Pils, vin; og \\o/",
      description: "Ta med:\r\n- øl\n- mat",
      startDate: "2026-07-15",
   });
   const url = `http://localhost/event/${eventId}`;
   expect(lines).toContain("SUMMARY:Pils\\, vin\\; og \\\\o/");
   expect(lines).toContain(`DESCRIPTION:Ta med:\\n- øl\\n- mat\\n\\n${url}`);
   expect(lines).toContain(`URL:${url}`);
});

it.each([
   ["summer", "2026-07-15", "20260715T163000Z", "20260715T183000Z"],
   ["winter", "2026-01-15", "20260115T173000Z", "20260115T193000Z"],
])("starts at the Norwegian time in the %s", async (_, startDate, start, end) => {
   const { lines } = await download({ startDate, startTime: "18:30" });
   expect(lines).toContain(`DTSTART:${start}`);
   expect(lines).toContain(`DTEND:${end}`);
});

it("lasts all day when the event has no time", async () => {
   const { lines } = await download({ startDate: "2026-12-31" });
   expect(lines).toContain("DTSTART;VALUE=DATE:20261231");
   expect(lines).toContain("DTEND;VALUE=DATE:20270101");
});

it("includes the last day of an event over several days", async () => {
   const { lines } = await download({ startDate: "2026-10-23", endDate: "2026-10-25" });
   expect(lines).toContain("DTSTART;VALUE=DATE:20261023");
   expect(lines).toContain("DTEND;VALUE=DATE:20261026");
});

it("lasts until midnight in Norway on the last day when the event has a time", async () => {
   const { lines } = await download({ startDate: "2026-10-23", startTime: "18:30", endDate: "2026-10-25" });
   // The clocks go back on the last day
   expect(lines).toContain("DTSTART:20261023T163000Z");
   expect(lines).toContain("DTEND:20261025T230000Z");
});

it("splits long lines without breaking up letters", async () => {
   const description = "Blåbærsyltetøy 🎉 ".repeat(20).trim();
   const { file, lines } = await download({ description, startDate: "2026-07-15" });
   for (const line of file.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
   }
   expect(lines.find((line) => line.startsWith("DESCRIPTION:"))).toContain(description);
});

it("is not found for an event without a date", async () => {
   await expect(download({ startDate: null })).rejects.toMatchObject({ status: 404 });
});

it("is only found by organizers when the event is hidden from others", async () => {
   const eventId = await createEvent({ startDate: "2026-07-15", visibility: "event-organizers" });
   await insertOrUpdateExternalUser({ id: "ola", email: "ola@example.com", name: "ola", photo: undefined });
   await insertUser("ola", RoleName.Member);

   expect(await loadAs("kari", eventId)).toMatchObject({ status: 200 });
   await expect(loadAs("ola", eventId)).rejects.toMatchObject({ status: 404 });
});

it("is not found for a deleted event", async () => {
   const eventId = await createEvent({ startDate: "2026-07-15" });
   await deleteEvent(eventId);
   await expect(loadAs("kari", eventId)).rejects.toMatchObject({ status: 404 });
});

it("requires login", async () => {
   const eventId = await createEvent({ startDate: "2026-07-15" });
   const response: unknown = await load(eventId).catch((error: unknown) => error);
   expect(response).toMatchObject({ status: 302 });
   expect((response as Response).headers.get("Location")).toBe("/login");
});
