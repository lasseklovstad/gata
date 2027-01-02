import { expect, it } from "vitest";

import { splitMedia } from "./media";

it("accepts media the browser doesn't know the type of, and separates other files", () => {
   const { media, others } = splitMedia([
      new File(["x"], "IMG_1234.HEIC"),
      new File(["x"], "tur.mov"),
      new File(["x"], "bilde.png", { type: "image/png" }),
      new File(["x"], "referat.pdf", { type: "application/pdf" }),
      new File(["x"], "ukjent"),
   ]);

   expect(media.map(({ name, type }) => [name, type])).toEqual([
      ["IMG_1234.HEIC", "image/heic"],
      ["tur.mov", "video/quicktime"],
      ["bilde.png", "image/png"],
   ]);
   expect(others.map(({ name }) => name)).toEqual(["referat.pdf", "ukjent"]);
});
