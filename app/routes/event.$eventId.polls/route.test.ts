import { describe, expect, it } from "vitest";

import { getEventPolls, insertEvent, insertNewPoll } from "~/.server/db/gataEvent";
import { getUser, insertOrUpdateExternalUser, insertUser } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { action } from "./route";

const addMember = async (id: string) => {
   await insertOrUpdateExternalUser({ id, email: `${id}@example.com`, name: id, photo: undefined });
   return insertUser(id, RoleName.Member);
};

describe("voting in a poll", () => {
   it("registers the vote on the logged in user, even if the form has the id of someone else", async () => {
      const olaId = await addMember("ola");
      const kariId = await addMember("kari");
      const eventId = await insertEvent({ title: "Gata Pils", description: "", createdBy: kariId });
      await insertNewPoll(
         eventId,
         {
            name: "Hva skal vi drikke?",
            type: "text",
            canSelectMultiple: false,
            canAddSuggestions: false,
            isAnonymous: false,
         },
         ["Øl", "Saft"]
      );
      const kari = await getUser(kariId);
      const [{ poll }] = await getEventPolls(eventId, kari);
      const [beer, juice] = poll.pollOptions;

      const vote = async (loggedInAs: string, userId: string, optionId: number) => {
         const session = await sessionStorage.getSession();
         session.set("user", {
            id: loggedInAs,
            email: `${loggedInAs}@example.com`,
            name: loggedInAs,
            photo: undefined,
         });
         const request = new Request(`http://localhost/event/${eventId}/polls`, {
            method: "POST",
            headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
            body: new URLSearchParams({
               intent: "pollVote",
               pollId: String(poll.id),
               userId,
               options: String(optionId),
            }),
         });
         return action({ request, params: { eventId: String(eventId) } } as Parameters<typeof action>[0]);
      };

      await vote("kari", kariId, beer.id);
      await vote("ola", kariId, juice.id);

      const [{ poll: pollAfter }] = await getEventPolls(eventId, kari);
      const votes = pollAfter.pollVotes.map(({ userId, pollOptionId }) => ({ userId, pollOptionId }));
      expect(votes).toHaveLength(2);
      expect(votes).toContainEqual({ userId: kariId, pollOptionId: beer.id });
      expect(votes).toContainEqual({ userId: olaId, pollOptionId: juice.id });
   });
});
