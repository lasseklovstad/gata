import { describe, expect, it } from "vitest";

import { getUser, insertOrUpdateExternalUser, insertUser, updateLinkedExternalUsers } from "~/.server/db/user";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { memberIntent } from "./intent";
import { action } from "./route";

const addExternalUser = (id: string) =>
   insertOrUpdateExternalUser({ id, email: `${id}@example.com`, name: id, photo: undefined });

const addUser = async (id: string, role: RoleName) => {
   await addExternalUser(id);
   return insertUser(id, role);
};

const submit = async (loggedInAs: string, memberId: string, fields: Record<string, string>) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: loggedInAs, email: `${loggedInAs}@example.com`, name: loggedInAs, photo: undefined });
   const request = new Request(`http://localhost/member/${memberId}`, {
      method: "POST",
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
      body: new URLSearchParams(fields),
   });
   return action({ request, params: { memberId } } as Parameters<typeof action>[0]);
};

const changePrimaryEmail = (loggedInAs: string, memberId: string, primaryUserEmail: string) =>
   submit(loggedInAs, memberId, { intent: memberIntent.updatePrimaryUserEmail, primaryUserEmail });

// Like a checkbox, emailSubscription is left out when off
const setEmailSubscription = (loggedInAs: string, memberId: string, isOn: boolean) =>
   submit(loggedInAs, memberId, {
      intent: memberIntent.updateEmailSubscription,
      ...(isOn ? { emailSubscription: "on" } : {}),
   });

const getPrimaryId = async (memberId: string) => (await getUser(memberId)).primaryExternalUserId;

describe("changing the primary email of a member", () => {
   it("works for an admin when the email is linked to the member", async () => {
      await addUser("admin", RoleName.Admin);
      const memberId = await addUser("kari", RoleName.Member);
      await addExternalUser("kari-jobb");
      await updateLinkedExternalUsers(memberId, ["kari", "kari-jobb"]);

      await changePrimaryEmail("admin", memberId, "kari-jobb");
      expect(await getPrimaryId(memberId)).toBe("kari-jobb");
   });

   it("is refused for a member that is not an admin", async () => {
      await addUser("ola", RoleName.Member);
      const memberId = await addUser("kari", RoleName.Member);
      await addExternalUser("kari-jobb");
      await updateLinkedExternalUsers(memberId, ["kari", "kari-jobb"]);

      await expect(changePrimaryEmail("ola", memberId, "kari-jobb")).rejects.toMatchObject({ status: 403 });
      expect(await getPrimaryId(memberId)).toBe("kari");
   });

   it("is refused when the email is not linked to the member", async () => {
      await addUser("admin", RoleName.Admin);
      const memberId = await addUser("kari", RoleName.Member);
      await addExternalUser("fremmed");

      await expect(changePrimaryEmail("admin", memberId, "fremmed")).rejects.toMatchObject({ status: 400 });
      expect(await getPrimaryId(memberId)).toBe("kari");
   });
});

describe("turning email on and off for a member", () => {
   it("works for an admin, and only changes that member", async () => {
      const adminId = await addUser("admin", RoleName.Admin);
      const memberId = await addUser("kari", RoleName.Member);

      await setEmailSubscription("admin", memberId, true);
      expect(await getUser(memberId)).toMatchObject({ subscribe: true });
      expect(await getUser(adminId)).toMatchObject({ subscribe: false });

      await setEmailSubscription("admin", memberId, false);
      expect(await getUser(memberId)).toMatchObject({ subscribe: false });
   });

   it("is refused for a member that is not an admin", async () => {
      await addUser("ola", RoleName.Member);
      const memberId = await addUser("kari", RoleName.Member);

      await expect(setEmailSubscription("ola", memberId, true)).rejects.toMatchObject({ status: 403 });
      expect(await getUser(memberId)).toMatchObject({ subscribe: false });
   });
});
