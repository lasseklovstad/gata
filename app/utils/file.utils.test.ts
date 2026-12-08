import { describe, expect, it } from "vitest";

import { getMediaSizeProps } from "./file.utils";

describe("getMediaSizeProps", () => {
   it("returns width and height when the dimensions are known", () => {
      expect(getMediaSizeProps({ width: 4032, height: 3024 })).toEqual({ width: 4032, height: 3024 });
   });

   it("omits the size when the upload's dimensions were unknown (stored as 0x0)", () => {
      expect(getMediaSizeProps({ width: 0, height: 0 })).toEqual({});
   });

   it("omits the size when only one dimension is known", () => {
      expect(getMediaSizeProps({ width: 800, height: 0 })).toEqual({});
   });
});
