import { beforeEach, describe, expect, it } from "vitest";

import { getEventPolls, insertEvent, insertNewPoll } from "~/.server/db/gataEvent";
import { getUser, insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { action } from "./route";

const addMember = async (id: string) => {
   await insertOrUpdateExternalUser({ id, email: `${id}@example.com`, name: id, photo: undefined });
   return insertUser(id, RoleName.Member);
};

const addPoll = async (
   eventId: number,
   name: string,
   settings: { canSelectMultiple?: boolean; canAddSuggestions?: boolean } = {}
) => {
   await insertNewPoll(
      eventId,
      { name, type: "text", canSelectMultiple: false, canAddSuggestions: false, isAnonymous: false, ...settings },
      ["Øl", "Saft"]
   );
   return getPollByName(eventId, name);
};

let kariId: string;
let karisEvent: number;
let olasEvent: number;

const findPoll = async (eventId: number, name: string) => {
   const polls = await getEventPolls(eventId, await getUser(kariId));
   return polls.find(({ poll }) => poll.name === name)?.poll;
};

const getPollByName = async (eventId: number, name: string) => {
   const poll = await findPoll(eventId, name);
   if (!poll) throw new Error(`Could not find poll ${name}`);
   return poll;
};

const submit = async (loggedInAs: string, eventId: number, form: [string, string | number][]) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: loggedInAs, email: `${loggedInAs}@example.com`, name: loggedInAs, photo: undefined });
   const request = new Request(`http://localhost/event/${eventId}/polls`, {
      method: "POST",
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
      body: new URLSearchParams(form.map(([key, value]) => [key, String(value)])),
   });
   return action({ request, params: { eventId: String(eventId) } } as Parameters<typeof action>[0]);
};

const vote = (eventId: number, pollId: number, optionIds: number[]) =>
   submit("ola", eventId, [
      ["intent", "pollVote"],
      ["pollId", pollId],
      ...optionIds.map((id): [string, number] => ["options", id]),
   ]);

const addOption = (loggedInAs: string, eventId: number, pollId: number) =>
   submit(loggedInAs, eventId, [
      ["intent", "addPollOptions"],
      ["pollId", pollId],
      ["type", "text"],
      ["textOption", "Vin"],
   ]);

const getVotes = async (eventId: number, name: string) =>
   (await getPollByName(eventId, name)).pollVotes.map((v) => v.pollOptionId).sort((a, b) => a - b);

const getOptions = async (eventId: number, name: string) =>
   (await getPollByName(eventId, name)).pollOptions.map((o) => o.textOption);

beforeEach(async () => {
   kariId = await addMember("kari");
   const olaId = await addMember("ola");
   karisEvent = await insertEvent({ title: "Karis fest", description: "", createdBy: kariId });
   olasEvent = await insertEvent({ title: "Olas fest", description: "", createdBy: olaId });
});

describe("voting", () => {
   it("rejects several options in a single choice poll and keeps the earlier vote", async () => {
      const { id, pollOptions } = await addPoll(karisEvent, "Drikke");
      const [beer, juice] = pollOptions;
      await vote(karisEvent, id, [beer.id]);

      await expect(vote(karisEvent, id, [beer.id, juice.id])).rejects.toMatchObject({ status: 400 });

      expect(await getVotes(karisEvent, "Drikke")).toEqual([beer.id]);
   });

   it("accepts several options in a multiple choice poll", async () => {
      const { id, pollOptions } = await addPoll(karisEvent, "Drikke", { canSelectMultiple: true });
      const optionIds = pollOptions.map((option) => option.id);

      await vote(karisEvent, id, optionIds);

      expect(await getVotes(karisEvent, "Drikke")).toEqual(optionIds);
   });

   it("rejects an option from another poll", async () => {
      const drinks = await addPoll(karisEvent, "Drikke");
      const food = await addPoll(karisEvent, "Mat");

      await expect(vote(karisEvent, drinks.id, [food.pollOptions[0].id])).rejects.toMatchObject({ status: 400 });

      expect(await getVotes(karisEvent, "Drikke")).toEqual([]);
   });

   it("rejects a poll from another event", async () => {
      const { id, pollOptions } = await addPoll(karisEvent, "Drikke");

      await expect(vote(olasEvent, id, [pollOptions[0].id])).rejects.toMatchObject({ status: 400 });

      expect(await getVotes(karisEvent, "Drikke")).toEqual([]);
   });
});

describe("adding options", () => {
   it("only lets organizers add options when suggestions are off", async () => {
      const { id } = await addPoll(karisEvent, "Drikke");

      await expect(addOption("ola", karisEvent, id)).rejects.toMatchObject({ status: 400 });
      expect(await getOptions(karisEvent, "Drikke")).toEqual(["Øl", "Saft"]);

      await addOption("kari", karisEvent, id);
      expect(await getOptions(karisEvent, "Drikke")).toEqual(["Øl", "Saft", "Vin"]);
   });

   it("lets members add options when suggestions are on", async () => {
      const { id } = await addPoll(karisEvent, "Drikke", { canAddSuggestions: true });

      await addOption("ola", karisEvent, id);

      expect(await getOptions(karisEvent, "Drikke")).toEqual(["Øl", "Saft", "Vin"]);
   });

   it("rejects a poll from another event, even from an organizer", async () => {
      const { id } = await addPoll(karisEvent, "Drikke", { canAddSuggestions: true });

      await expect(addOption("ola", olasEvent, id)).rejects.toMatchObject({ status: 400 });

      expect(await getOptions(karisEvent, "Drikke")).toEqual(["Øl", "Saft"]);
   });
});

describe("changing polls as an organizer of another event", () => {
   it("does not delete the poll", async () => {
      const { id } = await addPoll(karisEvent, "Drikke");
      const deletePoll = (loggedInAs: string, eventId: number) =>
         submit(loggedInAs, eventId, [
            ["intent", "deletePoll"],
            ["pollId", id],
         ]);

      await expect(deletePoll("ola", olasEvent)).rejects.toMatchObject({ status: 400 });
      expect(await findPoll(karisEvent, "Drikke")).toBeDefined();

      await deletePoll("kari", karisEvent);
      expect(await findPoll(karisEvent, "Drikke")).toBeUndefined();
   });

   it("does not update the poll", async () => {
      const { id } = await addPoll(karisEvent, "Drikke");
      const rename = (loggedInAs: string, eventId: number) =>
         submit(loggedInAs, eventId, [
            ["intent", "updatePoll"],
            ["pollId", id],
            ["name", "Nytt navn"],
         ]);

      await expect(rename("ola", olasEvent)).rejects.toMatchObject({ status: 400 });
      expect(await findPoll(karisEvent, "Drikke")).toBeDefined();

      await rename("kari", karisEvent);
      expect(await findPoll(karisEvent, "Nytt navn")).toBeDefined();
   });
});
