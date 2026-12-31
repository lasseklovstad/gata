import type { Page } from "@playwright/test";

type DragOptions = {
   x: number;
   y: number;
   start?: { x: number; y: number };
   /** Runs while the finger is still on the screen */
   beforeRelease?: () => Promise<void>;
};

/** Drags one finger from `start`, or the middle of the screen, with real touch input from the browser */
export const drag = async (page: Page, { x, y, start, beforeRelease }: DragOptions) => {
   const client = await page.context().newCDPSession(page);
   const { width, height } = page.viewportSize()!;
   const from = start ?? { x: width / 2, y: height / 2 };
   await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
   for (let step = 1; step <= 5; step++) {
      const point = { x: from.x + (x * step) / 5, y: from.y + (y * step) / 5 };
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
   }
   await beforeRelease?.();
   await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
   await client.detach();
};
