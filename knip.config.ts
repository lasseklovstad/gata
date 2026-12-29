import type { KnipConfig } from "knip";

export default {
   entry: ["public/sw.js", "e2e/mailbox.mjs"],
   ignoreDependencies: ["isbot"],
} satisfies KnipConfig;
