import { expect } from "@playwright/test";

import { ChatPage } from "../../pages/ChatPage";
import { env } from "../../pages/Environment";
import { testWithRoles as test } from "../../utils/fixtures";

const isLoaded = (image: HTMLImageElement) => image.complete && image.naturalWidth > 0;

test("Should show messages, replies and reactions to other members without reloading", async ({
   memberPage,
   adminPage,
}) => {
   const message = `Noen som vil ta en øl? ${Date.now()}`;
   const answer = `Ja, gjerne ${Date.now()}`;
   const memberChat = ChatPage(memberPage);
   const adminChat = ChatPage(adminPage);
   await adminChat.goto();
   await memberChat.goto();

   await memberChat.send(message);
   await expect(adminChat.getMessage(message).getByRole("img", { name: env.memberUsername })).toBeVisible();
   await adminChat.react(message, "Hjerte");
   await expect(memberChat.getMessage(message).getByRole("list", { name: "Reaksjoner" })).toContainText("1");

   await adminChat.reply(message, answer);
   // The reply quotes the message
   await expect(memberChat.getMessage(answer).getByRole("link")).toContainText(message);
});

test("Should send pictures that other members can open in fullscreen", async ({ memberPage, adminPage }) => {
   const text = `Bilder fra turen ${Date.now()}`;
   const memberChat = ChatPage(memberPage);
   const adminChat = ChatPage(adminPage);
   await adminChat.goto();
   await memberChat.goto();

   await memberChat.pickImages(["public/apple-touch-icon.png", "public/favicon-96x96.png"]);
   await memberPage.getByRole("button", { name: "Fjern favicon-96x96.png" }).click();
   await expect(memberChat.selectedImages).toHaveCount(1);
   await memberChat.send(text);
   await expect(memberChat.selectedImages).toHaveCount(0);

   const thumbnails = adminChat.getMessage(text).getByRole("button", { name: "Se bilde i fullskjerm" });
   await expect(thumbnails).toHaveCount(1);
   await expect.poll(() => thumbnails.locator("img").evaluate(isLoaded)).toBe(true);
   await thumbnails.click();
   await expect.poll(() => adminPage.getByRole("dialog").locator("img").evaluate(isLoaded)).toBe(true);
});

test("Should keep the message and pictures when the upload fails, so they can be sent again", async ({
   memberPage,
}) => {
   const text = `Bilde med dårlig dekning ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   await chat.pickImages(["public/apple-touch-icon.png"]);
   await chat.inputMessage.fill(text);
   await memberPage.route("**/e2e-media/*", (route) => route.abort(), { times: 1 });

   await chat.inputMessage.press("Enter");
   await expect(memberPage.getByRole("alert")).toBeVisible();
   await expect(chat.inputMessage).toHaveValue(text);
   await expect(chat.selectedImages).toHaveCount(1);

   await chat.inputMessage.press("Enter");
   await expect(chat.getMessage(text).getByRole("button", { name: "Se bilde i fullskjerm" })).toBeVisible();
});

test("Should put the message back when it can't be sent, so it can be sent again", async ({ memberPage }) => {
   const original = `Melding å svare på ${Date.now()}`;
   const text = `Uten dekning ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   await chat.send(original);
   await chat.getMessage(original).hover();
   await chat.getMessage(original).getByRole("button", { name: "Svar" }).click();
   await chat.pickImages(["public/apple-touch-icon.png"]);
   await chat.inputMessage.fill(text);
   await memberPage.route("**/chat/action", (route) => route.abort(), { times: 1 });

   await chat.buttonSend.click();
   await expect(memberPage.getByRole("alert")).toHaveText("Kunne ikke sende meldingen. Prøv igjen.");
   await expect(chat.inputMessage).toHaveValue(text);
   await expect(chat.selectedImages).toHaveCount(1);

   await chat.buttonSend.click();
   await expect(chat.getMessage(text).getByRole("link")).toContainText(original);
   await expect(chat.getMessage(text).getByRole("button", { name: "Se bilde i fullskjerm" })).toBeVisible();
   await expect(chat.inputMessage).toHaveValue("");
   await expect(memberPage.getByRole("alert")).toBeHidden();
});

test("Should keep what is being written when a new message can't be marked as read", async ({
   memberPage,
   adminPage,
}) => {
   const message = `Ny melding ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   await chat.inputMessage.fill("Et utkast");
   await memberPage.route("**/chat/action", (route) => route.abort());
   const failed = memberPage.waitForEvent("requestfailed", (request) => request.url().endsWith("/chat/action"));

   await adminPage.request.post("/chat?index", { form: { intent: "createMessage", message } });
   await failed;
   await expect(chat.getMessage(message)).toBeVisible();
   await expect(chat.inputMessage).toHaveValue("Et utkast");

   // Tried again when the connection is back
   await memberPage.unroute("**/chat/action");
   const read = memberPage.waitForResponse("**/chat/action");
   await memberPage.evaluate(() => window.dispatchEvent(new Event("online")));
   expect((await read).ok()).toBe(true);
});

test("Should keep a picture pasted during an upload for the next message", async ({ memberPage }) => {
   const text = `Bilde på vei ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   await chat.pickImages(["public/apple-touch-icon.png"]);
   await chat.inputMessage.fill(text);
   let finishUpload = () => {};
   const canUpload = new Promise<void>((resolve) => (finishUpload = resolve));
   await memberPage.route("**/e2e-media/*", async (route) => {
      if (route.request().method() === "PUT") await canUpload;
      await route.continue();
   });

   await chat.buttonSend.click();
   await chat.inputMessage.evaluate((element) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File(["x"], "skjermbilde.png", { type: "image/png" }));
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
   });
   await expect(chat.selectedImages).toHaveCount(2);
   finishUpload();

   await expect(chat.getMessage(text).getByRole("button", { name: "Se bilde i fullskjerm" })).toHaveCount(1);
   await expect(chat.selectedImages).toHaveCount(1);
   await expect(memberPage.getByRole("button", { name: "Fjern skjermbilde.png" })).toBeVisible();
});

test("Should add pictures in formats the browser doesn't know, and say which files can't be added", async ({
   memberPage,
}) => {
   const chat = ChatPage(memberPage);
   await chat.goto();
   // The browser gives the file an empty type, like for HEIC on many computers
   await chat.inputMessage.evaluate((element) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File(["x"], "IMG_1234.HEIC"));
      clipboardData.items.add(new File(["x"], "referat.pdf", { type: "application/pdf" }));
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
   });

   await expect(chat.selectedImages).toHaveCount(1);
   await expect(memberPage.getByRole("button", { name: "Fjern IMG_1234.HEIC" })).toBeVisible();
   await expect(memberPage.getByRole("alert")).toContainText("referat.pdf");
});

test("Should tag a member when choosing them with Enter, without sending the message", async ({
   memberPage,
   adminPage,
}) => {
   await adminPage.request.post("/subscribe", {
      data: { endpoint: "http://localhost:9/push", keys: { p256dh: "x", auth: "x" } },
   });
   const chat = ChatPage(memberPage);
   await chat.goto();

   await chat.inputMessage.pressSequentially("@admin");
   await expect(memberPage.getByRole("option", { name: env.adminUsername })).toBeVisible();
   await chat.inputMessage.press("Enter");
   await expect(chat.inputMessage).toHaveValue(`@${env.adminUsername} `);

   // The list goes away when the message is sent without choosing anyone
   await chat.inputMessage.fill("");
   await chat.inputMessage.pressSequentially("@admin");
   await expect(memberPage.getByRole("option", { name: env.adminUsername })).toBeVisible();
   await chat.buttonSend.click();
   await expect(chat.inputMessage).toHaveValue("");
   await expect(memberPage.getByRole("option")).toHaveCount(0);

   await adminPage.request.delete("/subscribe", { data: { endpoint: "http://localhost:9/push" } });
});

test("Should open at the newest message and go to an older one from a quote", async ({ memberPage }) => {
   const first = `Første ${Date.now()}`;
   const answer = `Svar ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   await chat.send(first);
   const id = (await chat.getMessage(first).getAttribute("id"))!.replace("message-", "");
   for (let i = 0; i < 20; i++) {
      await memberPage.request.post("/chat?index", { form: { intent: "createMessage", message: `Melding ${i}` } });
   }
   await memberPage.request.post("/chat?index", {
      form: { intent: "createMessage", message: answer, replyToId: id },
   });

   await chat.goto();
   await expect(chat.getMessage(answer)).toBeInViewport();
   await expect(memberPage.locator(`#message-${id}`)).not.toBeInViewport();

   await chat.getMessage(answer).getByRole("link").click();
   await expect(memberPage.locator(`#message-${id}`)).toBeInViewport();
});

test("Should show how many messages are unread until the chat is opened", async ({ memberPage, adminPage }) => {
   const write = (message: string) =>
      adminPage.request.post("/chat?index", { form: { intent: "createMessage", message } });
   const chatLink = memberPage.getByRole("banner").getByRole("link", { name: "Prat" });
   const waitUntilRead = () =>
      memberPage.waitForResponse((response) => response.request().postData()?.includes("markAsRead") ?? false);
   await write("Lest");
   const readEarlier = waitUntilRead();
   await memberPage.goto("/chat");
   await readEarlier;
   await memberPage.goto("/home");
   await expect(chatLink).toHaveAccessibleName("Prat");

   await write("Ulest 1");
   await write("Ulest 2");
   await memberPage.reload();
   await expect(chatLink).toHaveAccessibleName("Prat 2 uleste meldinger");

   const readFirst = waitUntilRead();
   await chatLink.click();
   await readFirst;
   // Messages that arrive while the chat is open are also read
   const readNext = waitUntilRead();
   await write("Ulest 3");
   await readNext;
   await memberPage.goto("/home");
   await expect(chatLink).toHaveAccessibleName("Prat");
});

test("Should show when another member has read a message, without reloading", async ({ memberPage, adminPage }) => {
   const message = `Har du lest denne? ${Date.now()}`;
   const memberChat = ChatPage(memberPage);
   await adminPage.goto("/home");
   await memberChat.goto();

   await memberChat.send(message);
   await expect(memberChat.getMessage(message)).toContainText("Sendt");

   await adminPage.goto("/chat");
   await expect(
      memberChat.getMessage(message).getByRole("img", { name: `Lest av ${env.adminUsername}` })
   ).toBeVisible();
   await expect(memberChat.getMessage(message)).not.toContainText("Sendt");

   await memberChat.getMessage(message).getByText(message).click();
   await expect(memberChat.getMessage(message)).toContainText(`Lest av ${env.adminUsername}`);
});

test("Should turn notifications from the chat off and on in the profile", async ({ memberPage }) => {
   const dialog = memberPage.getByRole("dialog").filter({ hasText: "Rediger profil" });
   const chatSwitch = dialog.getByRole("switch", { name: "Notifikasjoner fra praten" });
   const openProfile = async () => {
      await memberPage.getByRole("button", { name: "Åpne meny" }).click();
      await memberPage.getByRole("menuitem", { name: "Rediger profil" }).click();
   };
   await ChatPage(memberPage).goto();

   for (const isOn of [false, true]) {
      await openProfile();
      await chatSwitch.setChecked(isOn);
      await dialog.getByRole("button", { name: "Lagre" }).click();
      await expect(dialog).toBeHidden();
      await openProfile();
      await expect(chatSwitch).toBeChecked({ checked: isOn });

      await memberPage.reload();
      await openProfile();
      await expect(chatSwitch).toBeChecked({ checked: isOn });
      await dialog.getByRole("button", { name: "Avbryt" }).click();
   }
});

test("Should make the field taller for each line, and small again when the message is sent", async ({ memberPage }) => {
   const text = `Siste linje ${Date.now()}`;
   const chat = ChatPage(memberPage);
   await chat.goto();
   const getHeight = () => chat.inputMessage.evaluate((element) => element.clientHeight);
   const oneLine = await getHeight();

   await chat.inputMessage.pressSequentially("Første linje");
   await chat.inputMessage.press("Shift+Enter");
   await expect.poll(getHeight).toBeGreaterThan(oneLine);
   const twoLines = await getHeight();
   await chat.inputMessage.press("Shift+Enter");
   await expect.poll(getHeight).toBeGreaterThan(twoLines);

   // At the max height it scrolls to the new line
   for (let i = 0; i < 8; i++) {
      await chat.inputMessage.press("Shift+Enter");
   }
   await expect
      .poll(() => chat.inputMessage.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop))
      .toBeLessThan(2);

   await chat.inputMessage.pressSequentially(text);
   await chat.inputMessage.press("Enter");
   await expect(chat.getMessage(text)).toBeVisible();
   await expect.poll(getHeight).toBe(oneLine);
});

test("Should keep the text in the field, and add the new line where the cursor is", async ({ memberPage }) => {
   const chat = ChatPage(memberPage);
   await chat.goto();

   await chat.inputMessage.pressSequentially("Hei der");
   await chat.inputMessage.press("Shift+Enter");
   await expect(chat.inputMessage).toHaveValue("Hei der\n");

   await chat.inputMessage.press("ArrowLeft");
   for (let i = 0; i < " der".length; i++) {
      await chat.inputMessage.press("ArrowLeft");
   }
   await chat.inputMessage.press("Shift+Enter");
   await chat.inputMessage.pressSequentially("på");
   await expect(chat.inputMessage).toHaveValue("Hei\npå der\n");

   await chat.inputMessage.press("Escape");
   await expect(chat.inputMessage).toHaveValue("Hei\npå der\n");
});

test("Should not let someone who isn't a member read the chat", async ({ nonMemberPage }) => {
   await nonMemberPage.goto("/chat");
   // They are already logged in, so the login page sends them home
   await expect(nonMemberPage).toHaveURL(/\/home$/);
   await expect(ChatPage(nonMemberPage).heading).toBeHidden();
});
