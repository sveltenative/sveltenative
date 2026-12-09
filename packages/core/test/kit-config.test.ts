import { expect, it } from "vitest";
import type { KitConfig } from "#kit/vite";

it("types the SvelteKit compiler options as Svelte does, so the runes callback from `sv create` checks", () => {
  const kit: KitConfig = {
    compilerOptions: {
      runes: ({ filename }) =>
        filename.split(/[/\\]/).includes("node_modules") ? undefined : true,
    },
  };
  const runes = kit.compilerOptions?.runes;
  expect(
    typeof runes === "function"
      ? runes({ filename: "/app/src/routes/+page.svelte" })
      : runes,
  ).toBe(true);
});
