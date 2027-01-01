import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { EventPage } from "e2e/pages/EventPage";
import { HomePage } from "e2e/pages/HomePage";
import { testWithRoles as test } from "e2e/utils/fixtures";
import { drag } from "e2e/utils/touch";

const createEvent = async (page: Page, title: string) => {
   const response = await page.request.post("/home/new-event", { form: { title, visibility: "everyone" } });
   return new URL(response.url()).pathname;
};

/** Registers a file in the app itself, which is faster than uploading and gives a known address */
const addImage = async (page: Page, eventPath: string, url: string, type = "image/png") => {
   const cloudId = `${Date.now()}${url}`;
   await page.request.post(`${eventPath}/images`, {
      form: { intent: "upload-media", "files[0].id": cloudId, "files[0].type": type, "files[0].url": url },
   });
   return cloudId;
};

/** An event with images can't be deleted */
const deleteImagesAndEvent = async (page: Page, eventPath: string, cloudIds: string[]) => {
   for (const image of cloudIds) {
      await page.request.delete(`${eventPath}/images`, { form: { intent: "deleteImages", image } });
   }
   await page.goto(eventPath);
   await EventPage(page).deleteEvent();
   await expect(HomePage(page).memberWelcomeTitle).toBeVisible();
};

test("Should react to one image after another in fullscreen", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med reaksjoner");
   const cloudIds = [
      await addImage(memberPage, eventPath, "/apple-touch-icon.png"),
      await addImage(memberPage, eventPath, "/favicon-96x96.png"),
   ];
   const fullscreen = memberPage.getByRole("dialog");
   const heart = fullscreen.getByRole("radio", { name: "Hjerte" });
   const reactions = fullscreen.getByRole("list", { name: "Reaksjoner" });

   await memberPage.goto(`${eventPath}/images`);
   await memberPage.getByRole("button", { name: "Se bilde i fullskjerm" }).first().click();
   await heart.click();
   await expect(reactions).toContainText("1");
   await expect(heart).toBeChecked();

   await fullscreen.getByRole("button", { name: "Neste bilde" }).click();
   await expect(heart).not.toBeChecked();
   await heart.click();
   await expect(reactions).toContainText("1");

   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});

test("Should swipe between images in fullscreen", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med sveiping");
   const urls = ["/apple-touch-icon.png", "/favicon-96x96.png", "/web-app-manifest-192x192.png"];
   const cloudIds: string[] = [];
   for (const url of urls) {
      cloudIds.push(await addImage(memberPage, eventPath, url));
   }
   await memberPage.goto(`${eventPath}/images`);
   const thumbnails = memberPage.getByRole("button", { name: "Se bilde i fullskjerm" });
   await expect(thumbnails).toHaveCount(3);
   const [first, second, third] = await thumbnails
      .locator("img")
      .evaluateAll((images) => images.map((image) => image.getAttribute("src")!));
   const image = memberPage.getByRole("dialog").locator("img[fetchpriority=high]");
   await thumbnails.first().click();
   await expect(image).toHaveAttribute("src", first);

   await drag(memberPage, { x: -200, y: 20 });
   await expect(image).toHaveAttribute("src", second);
   await drag(memberPage, { x: -200, y: 0 });
   await expect(image).toHaveAttribute("src", third);
   await drag(memberPage, { x: 200, y: 0 });
   await expect(image).toHaveAttribute("src", second);

   // Neither a vertical nor a short movement is a swipe. The last swipe shows that they didn't change the image.
   await drag(memberPage, { x: 60, y: 200 });
   await drag(memberPage, { x: 30, y: 0 });
   await drag(memberPage, { x: -200, y: 0 });
   await expect(image).toHaveAttribute("src", third);

   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});

test("Should swipe past an image that fails to load during the swipe", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med treg dekning");
   const cloudIds = [
      await addImage(memberPage, eventPath, "/slow-1.png"),
      await addImage(memberPage, eventPath, "/slow-2.png"),
   ];
   let failImages = () => {};
   const swiped = new Promise<void>((resolve) => (failImages = resolve));
   await memberPage.route("**/slow-*.png", async (route) => {
      await swiped;
      await route.abort();
   });
   await memberPage.goto(`${eventPath}/images`, { waitUntil: "domcontentloaded" });
   const fullscreen = memberPage.getByRole("dialog");
   const image = fullscreen.locator("img[fetchpriority=high]");
   await expect(async () => {
      await memberPage.getByRole("button", { name: "Se bilde i fullskjerm" }).first().click({ timeout: 1000 });
      await expect(fullscreen).toBeVisible({ timeout: 1000 });
   }).toPass();
   const firstSrc = await image.getAttribute("src");
   // Images that haven't loaded can be too small to touch
   await image.evaluate((element) => Object.assign(element.style, { width: "300px", height: "300px" }));

   await drag(memberPage, {
      x: -200,
      y: 0,
      beforeRelease: async () => {
         failImages();
         await expect(fullscreen.getByRole("alert")).toBeVisible();
      },
   });
   await expect(image).not.toHaveAttribute("src", firstSrc!);

   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});

test("Should change video with the arrow keys after using the video", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med videoer");
   const cloudIds: string[] = [];
   for (const url of ["/video-1.mp4", "/video-2.mp4", "/video-3.mp4"]) {
      cloudIds.push(await addImage(memberPage, eventPath, url, "video/mp4"));
   }
   await memberPage.goto(`${eventPath}/images`);
   const thumbnails = memberPage.getByRole("button", { name: "Se bilde i fullskjerm" });
   await expect(thumbnails).toHaveCount(3);
   const sources = await thumbnails
      .locator("source")
      .evaluateAll((elements) => elements.map((element) => element.getAttribute("src")!));
   const video = memberPage.getByRole("dialog").locator("video");
   await thumbnails.first().click();
   await video.focus();

   await memberPage.keyboard.press("ArrowRight");
   await expect(video.locator("source")).toHaveAttribute("src", sources[1]);
   await memberPage.keyboard.press("ArrowRight");
   await expect(video.locator("source")).toHaveAttribute("src", sources[2]);

   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});

test("Should upload images to an event", async ({ memberPage }) => {
   const eventPath = await createEvent(memberPage, "Tur med opplasting");
   await memberPage.goto(`${eventPath}/images`);
   await memberPage
      .getByRole("main")
      .locator("input[type=file]")
      .setInputFiles(["public/apple-touch-icon.png", "public/favicon-96x96.png"]);

   const images = memberPage.getByRole("button", { name: "Se bilde i fullskjerm" }).locator("img");
   await expect(images).toHaveCount(2);
   const getWidths = () =>
      images.evaluateAll((elements) => elements.map((element) => (element as HTMLImageElement).naturalWidth).sort());
   await expect.poll(getWidths).toEqual([180, 96]);

   const sources = await images.evaluateAll((elements) => elements.map((element) => element.getAttribute("src")!));
   const cloudIds = sources.map((source) => source.split("/").at(-1)!);
   await deleteImagesAndEvent(memberPage, eventPath, cloudIds);
});
