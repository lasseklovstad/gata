import { createECDH, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import { eq } from "drizzle-orm";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import webpush from "web-push";

import { db } from "db/config.server";
import { role } from "db/schema";
import { action as rootAction, loader as rootLoader } from "~/root";
import { loader as tokenLoader } from "~/routes/api.sas-token";
import { loader } from "~/routes/chat._index/route";
import { action } from "~/routes/chat.action";
import { loader as streamLoader } from "~/routes/chat.stream";
import { action as eventAction } from "~/routes/event.$eventId._index/route";
import { sessionStorage } from "~/utils/auth.server";
import { RoleName } from "~/utils/roleUtils";

import { insertChatMessage } from "../db/chat";
import { insertEvent, insertEventMessage, insertEventMessageReply } from "../db/gataEvent";
import { insertPushSubscription } from "../db/pushSubscriptions";
import { insertRole } from "../db/role";
import { deleteUser, insertOrUpdateExternalUser, insertUser } from "../db/user";

let pushed: string[] = [];

const server = setupServer(
   http.post<{ name: string }>("https://push.example.com/:name", ({ params }) => {
      pushed.push(params.name);
      return new HttpResponse(null, { status: 201 });
   })
);

beforeAll(() => {
   const { publicKey, privateKey } = webpush.generateVAPIDKeys();
   vi.stubEnv("PWA_PUBLIC_KEY", publicKey);
   vi.stubEnv("PWA_PRIVATE_KEY", privateKey);
   server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
   pushed = [];
});
afterAll(() => {
   server.close();
   vi.unstubAllEnvs();
});

/** Everyone has push notifications */
const addUser = async (name: string, roleName?: RoleName) => {
   await insertOrUpdateExternalUser({ id: name, email: `${name}@example.com`, name, photo: undefined });
   const userId = await insertUser(name, roleName);
   const endpoint = `https://push.example.com/${name}`;
   const p256dh = createECDH("prime256v1").generateKeys("base64url");
   await insertPushSubscription(userId, endpoint, {
      endpoint,
      keys: { p256dh, auth: randomBytes(16).toString("base64url") },
   });
   return userId;
};

const addMember = (name: string) => addUser(name, RoleName.Member);

const createRequest = async (name: string, path: string, init: RequestInit = {}) => {
   const session = await sessionStorage.getSession();
   session.set("user", { id: name, email: `${name}@example.com`, name, photo: undefined });
   return new Request(`https://gata.example.com${path}`, {
      ...init,
      headers: { Cookie: (await sessionStorage.commitSession(session)).split(";")[0] },
   });
};

const submit = async (name: string, fields: Record<string, string>, method = "POST") => {
   const request = await createRequest(name, "/chat/action", { method, body: new URLSearchParams(fields) });
   return await action({ request, params: {} } as Parameters<typeof action>[0]);
};

const submitToEvent = async (name: string, eventId: number, fields: Record<string, string>) => {
   const request = await createRequest(name, `/event/${eventId}?index`, {
      method: "POST",
      body: new URLSearchParams(fields),
   });
   return await eventAction({ request, params: { eventId: String(eventId) } } as Parameters<typeof eventAction>[0]);
};

const load = async (name: string, search = "") => {
   const request = await createRequest(name, `/chat${search}`);
   return await loader({ request, params: {} } as Parameters<typeof loader>[0]);
};

/** @returns the message as the other members see it */
const write = async (name: string, message: string, fields: Record<string, string> = {}) => {
   await submit(name, { intent: "createMessage", message, ...fields });
   return (await load(name)).messages.at(-1)!;
};

const saveProfile = async (name: string, fields: Record<string, string> = {}) => {
   // The browser sends an empty picture when no new one is chosen
   const body = new URLSearchParams({ intent: "updateProfile", name, picture: "", ...fields });
   const request = await createRequest(name, "/", { method: "PUT", body });
   return await rootAction({ request, params: {} } as Parameters<typeof rootAction>[0]);
};

const turnOffNotifications = (name: string) => saveProfile(name);

/** Who got a push notification since the last time */
const takePushed = async () => {
   // They are sent after the action has answered
   await sleep(100);
   return pushed.splice(0).sort();
};

describe("notifications about the chat", () => {
   it("go to the other members when someone writes a post", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("per");
      await addUser("ikke-medlem");

      await write("kari", "Hei @ikke-medlem");

      expect(await takePushed()).toEqual(["ola", "per"]);
   });

   it("go to those who have turned them off only when they are tagged", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("per");
      await turnOffNotifications("ola");

      await write("kari", "Hei alle");
      expect(await takePushed()).toEqual(["per"]);

      await write("kari", "Hei @ola");
      expect(await takePushed()).toEqual(["ola", "per"]);
   });

   it("only count as a tag for the one with the whole name", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("ola nordmann");
      await turnOffNotifications("ola");
      await turnOffNotifications("ola nordmann");

      await write("kari", "Hei @ola nordmann!");
      expect(await takePushed()).toEqual(["ola nordmann"]);

      await write("kari", "Hei @olav");
      expect(await takePushed()).toEqual([]);

      await write("kari", "Hei @ola, og @ola nordmann");
      expect(await takePushed()).toEqual(["ola", "ola nordmann"]);
   });

   it("come back when they are turned on again", async () => {
      await addMember("kari");
      await addMember("ola");
      await turnOffNotifications("ola");
      await saveProfile("ola", { chatSubscription: "on" });

      await write("kari", "Hei alle");

      expect(await takePushed()).toEqual(["ola"]);
   });

   it("are on for a new member who saved their profile before they became one", async () => {
      await addMember("kari");
      const ola = await addUser("ola");
      await saveProfile("ola");
      const memberRole = await db.query.role.findFirst({ where: eq(role.roleName, RoleName.Member) });
      await insertRole(memberRole!.id, ola);

      await write("kari", "Hei alle");

      expect(await takePushed()).toEqual(["ola"]);
   });

   it("about replies and reactions to your own message are off when they are turned off, unless you are tagged", async () => {
      await addMember("kari");
      await addMember("ola");
      const messageId = String((await write("kari", "Hei alle")).id);
      await takePushed();

      await submit("ola", { intent: "likeMessage", messageId, type: "heart" });
      await write("ola", "Hei", { replyToId: messageId });
      expect(await takePushed()).toEqual(["kari", "kari"]);

      await turnOffNotifications("kari");
      await submit("ola", { intent: "likeMessage", messageId, type: "party" });
      await write("ola", "Hei", { replyToId: messageId });
      expect(await takePushed()).toEqual([]);

      await write("ola", "Hei @kari", { replyToId: messageId });
      expect(await takePushed()).toEqual(["kari"]);
   });
});

describe("access to the chat", () => {
   it("is refused for a user who isn't a member", async () => {
      await addUser("gjest");

      await expect(load("gjest")).rejects.toMatchObject({ status: 403 });
      await expect(submit("gjest", { intent: "createMessage", message: "Hei" })).rejects.toMatchObject({ status: 403 });
      const request = await createRequest("gjest", "/chat/stream");
      await expect(streamLoader({ request, params: {} } as Parameters<typeof streamLoader>[0])).rejects.toMatchObject({
         status: 403,
      });
   });

   it("is needed to upload pictures to it", async () => {
      await addUser("gjest");
      const request = await createRequest("gjest", "/api/sas-token?chat=true&numberOfFiles=1");
      await expect(tokenLoader({ request, params: {} } as Parameters<typeof tokenLoader>[0])).rejects.toMatchObject({
         status: 403,
      });
   });

   it("can't be gained by replying or reacting through an event", async () => {
      const kari = await addMember("kari");
      await addUser("gjest");
      const eventId = await insertEvent({ title: "Hyttetur", createdBy: kari, description: "" });
      const messageId = String(insertChatMessage({ userId: kari, message: "Hei alle" }));

      await expect(
         submitToEvent("gjest", eventId, { intent: "replyMessage", messageId, reply: "Hei" })
      ).rejects.toMatchObject({ status: 400 });
      await expect(
         submitToEvent("gjest", eventId, { intent: "likeMessage", messageId, type: "heart" })
      ).rejects.toMatchObject({ status: 400 });
      expect((await load("kari")).messages).toMatchObject([{ message: "Hei alle", likes: [] }]);
      expect(await db.query.messageReplies.findMany()).toEqual([]);
   });

   it("doesn't give access to messages in events", async () => {
      const kari = await addMember("kari");
      const eventId = await insertEvent({ title: "Hyttetur", createdBy: kari, description: "" });
      const messageId = await insertEventMessage(eventId, kari, "Hei");
      const replyId = await insertEventMessageReply(kari, messageId, "Hei igjen");

      await expect(
         submit("kari", { intent: "createMessage", message: "Hei", replyToId: String(messageId) })
      ).rejects.toMatchObject({ status: 400 });
      await expect(
         submit("kari", { intent: "likeMessage", messageId: String(replyId), type: "heart" })
      ).rejects.toMatchObject({ status: 400 });
      expect((await load("kari")).messages).toEqual([]);
   });
});

it("reacts to both posts and replies in an event", async () => {
   const kari = await addMember("kari");
   const eventId = await insertEvent({ title: "Hyttetur", createdBy: kari, description: "" });
   const messageId = await insertEventMessage(eventId, kari, "Hei");
   const replyId = await insertEventMessageReply(kari, messageId, "Hei igjen");

   for (const id of [messageId, replyId]) {
      expect(
         await submitToEvent("kari", eventId, { intent: "likeMessage", messageId: String(id), type: "heart" })
      ).toEqual({ ok: true });
   }
});

const images = {
   "files[0].id": "b",
   "files[0].type": "image/png",
   "files[0].url": "/b.png",
   "files[0].width": "400",
   "files[0].height": "300",
   "files[1].id": "a",
   "files[1].type": "image/png",
   "files[1].url": "/a.png",
};

it("shows images in the order they were picked, with or without text", async () => {
   await addMember("kari");

   expect(await write("kari", "", images)).toMatchObject({
      message: "",
      images: [
         { cloudId: "b", cloudUrl: "/b.png", width: 400, height: 300 },
         { cloudId: "a", cloudUrl: "/a.png" },
      ],
   });
});

it("quotes the message a reply is to", async () => {
   await addMember("kari");
   await addMember("ola");
   const { id } = await write("kari", "", images);

   expect(await write("ola", "Fint!", { replyToId: String(id) })).toMatchObject({
      message: "Fint!",
      replyTo: { id, user: { name: "kari" }, numberOfImages: 2 },
   });
});

it("refuses a message with neither text nor images", async () => {
   await addMember("kari");

   await expect(submit("kari", { intent: "createMessage", message: "  " })).rejects.toMatchObject({ status: 400 });
   expect((await load("kari")).messages).toEqual([]);
});

it("shows the newest messages last, and goes back far enough to include the one a link points to", async () => {
   const kari = await addMember("kari");
   const ids = Array.from({ length: 60 }, (_, index) => insertChatMessage({ userId: kari, message: `${index}` }));

   const newest = await load("kari");
   expect(newest.messages.map(({ id }) => id)).toEqual(ids.slice(10));
   expect((await load("kari", `?limit=${newest.nextLimit}`)).messages).toHaveLength(60);

   expect((await load("kari", `?messageId=${ids[2]}`)).messages[0].id).toBe(ids[2]);
});

/** @returns how far the others have read, as this member sees it */
const getReaders = async (name: string) =>
   (await load(name)).readers.map(({ name, lastReadMessageId }) => [name, lastReadMessageId]);

describe("who has read the chat", () => {
   it("is shown to the other members, but only about members who have opened it", async () => {
      await addMember("kari");
      await addMember("ola");
      await addMember("per");
      const first = await write("kari", "En");
      const second = await write("kari", "To");
      expect(await getReaders("kari")).toEqual([]);

      await submit("ola", { intent: "markAsRead", messageId: String(first.id) });
      await submit("kari", { intent: "markAsRead", messageId: String(second.id) });

      expect(await getReaders("kari")).toEqual([["ola", first.id]]);
      expect(await getReaders("per")).toEqual([
         ["kari", second.id],
         ["ola", first.id],
      ]);
   });
});

const getUnread = async (name: string) => {
   const request = await createRequest(name, "/home");
   return (await rootLoader({ request, params: {} } as Parameters<typeof rootLoader>[0])).unreadChatMessages;
};

describe("unread messages", () => {
   it("are those from others since the last one the member has seen", async () => {
      await addMember("kari");
      await addMember("ola");
      await write("kari", "En");
      const { id } = await write("kari", "To");
      await write("ola", "Tre");
      expect(await getUnread("ola")).toBe(2);
      expect(await getUnread("kari")).toBe(1);

      await submit("ola", { intent: "markAsRead", messageId: String(id) });
      expect(await getUnread("ola")).toBe(0);

      await write("kari", "Fire");
      expect(await getUnread("ola")).toBe(1);
   });

   it("don't come back when another device has only seen older messages", async () => {
      await addMember("kari");
      await addMember("ola");
      const first = await write("kari", "En");
      const second = await write("kari", "To");

      await submit("ola", { intent: "markAsRead", messageId: String(second.id) });
      await submit("ola", { intent: "markAsRead", messageId: String(first.id) });

      expect(await getUnread("ola")).toBe(0);
   });

   it("include new messages after the newest ones were deleted together with their author", async () => {
      await addMember("kari");
      await addMember("ola");
      const per = await addMember("per");
      const first = await write("kari", "En");
      await write("per", "To");
      const last = await write("per", "Tre");
      await submit("ola", { intent: "markAsRead", messageId: String(last.id) });

      deleteUser(per);
      expect(await getUnread("ola")).toBe(0);
      expect(await getReaders("kari")).toEqual([["ola", first.id]]);

      await write("kari", "Fire");
      expect(await getUnread("ola")).toBe(1);
   });

   it("are not counted for someone who isn't a member", async () => {
      await addMember("kari");
      await addUser("gjest");
      await write("kari", "Hei");

      expect(await getUnread("gjest")).toBe(0);
   });
});
