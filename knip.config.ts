import type { KnipConfig } from "knip";

export default {
   entry: ["public/sw.js", "e2e/mailbox.mjs", "e2e/media.mjs", "e2e/azurite.mjs", "e2e/tailnet.mjs"],
   ignoreDependencies: ["isbot"],
} satisfies KnipConfig;
