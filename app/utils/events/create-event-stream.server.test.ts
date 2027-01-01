import { expect, it } from "vitest";

import { createEventStream } from "./create-event-stream.server";
import { emitter } from "./emitter.server";

const connect = () => {
   const controller = new AbortController();
   const request = new Request("https://gata.example.com/chat/stream", { signal: controller.signal });
   const reader = createEventStream(request, "chat").body!.pipeThrough(new TextDecoderStream()).getReader();
   const readData = async () => {
      let text = "";
      while (!/data: .*\n\n/.test(text)) text += (await reader.read()).value ?? "";
      return /data: (.*)\n/.exec(text)![1];
   };
   return { readData, disconnect: () => controller.abort() };
};

it("sends a new event when a page connects, connects again and when something happens", async () => {
   const first = connect();
   const events = [await first.readData()];
   emitter.emit("chat");
   events.push(await first.readData());
   first.disconnect();

   const second = connect();
   events.push(await second.readData());
   second.disconnect();

   expect(new Set(events).size).toBe(3);
});
