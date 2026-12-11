import { defineConfig } from "vitest/config";
import { sveltenative } from "./packages/core/src/vite.ts";

export default defineConfig({
  plugins: [sveltenative()],
  test: {
    globalSetup: ["scripts/test-binding.ts", "scripts/test-chromium.ts"],
    setupFiles: ["scripts/test-watchdog.ts"],
    css: { include: [/@awesome\.me\/webawesome/] },
    server: {
      deps: { inline: ["bits-ui", "vaul-svelte", "svelte-toolbelt", "runed"] },
    },
    include: [
      "packages/*/test/**/*.test.ts",
      "tools/*/test/**/*.test.ts",
      "apps/*/src/**/*.test.ts",
      "scripts/*.test.ts",
    ],
  },
});
