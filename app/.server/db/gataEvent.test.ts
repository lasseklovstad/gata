import { expect, it } from "vitest";

import { RoleName } from "~/utils/roleUtils";

import { getEventCoverImageByHearts, insertAzureBlob, insertEvent, insertImageLike } from "./gataEvent";
import { insertOrUpdateExternalUser, insertUser } from "./user";

const createUser = async (name: string) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   return insertUser(name, RoleName.Member);
};

const uploadImage = (eventId: number, cloudId: string, type: string) =>
   insertAzureBlob(eventId, [{ cloudId, cloudUrl: `/${cloudId}`, width: 1, height: 1, type }]);

it("has the image with most hearts as cover when a video has more", async () => {
   const kari = await createUser("kari");
   const ola = await createUser("ola");
   const per = await createUser("per");
   const eventId = await insertEvent({ title: "Hyttetur", description: "", createdBy: kari });
   await uploadImage(eventId, "one", "image/jpeg");
   await uploadImage(eventId, "two", "image/jpeg");
   await uploadImage(eventId, "video", "video/mp4");
   await insertImageLike(kari, "one", "heart");
   for (const userId of [kari, ola]) await insertImageLike(userId, "two", "heart");
   for (const userId of [kari, ola, per]) await insertImageLike(userId, "video", "heart");

   expect(await getEventCoverImageByHearts(eventId)).toMatchObject({ cloudId: "two" });
});
