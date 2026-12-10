import { defineConfig } from "vitest/config";
import { sveltenative } from "./packages/core/src/vite.ts";

export default defineConfig({
  plugins: [sveltenative()],
  test: {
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
