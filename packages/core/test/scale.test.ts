import { expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

it("reports the screen scale and updates it with resolution queries", () => {
  const view = render(Counter, {
    viewport: { width: 390, height: 844, scale: 2 },
  });
  installWindow();
  const changes: Array<boolean> = [];
  const twice = matchMedia("(resolution: 2dppx)");
  twice.addEventListener("change", (event) => {
    changes.push(event.matches);
  });
  expect([devicePixelRatio, twice.matches]).toEqual([2, true]);
  expect(matchMedia("(min-resolution: 3dppx)").matches).toBe(false);
  view.prefer({ scale: 3 });
  expect(devicePixelRatio).toBe(3);
  expect(twice.matches).toBe(false);
  expect(changes).toEqual([false]);
  expect(matchMedia("(min-resolution: 3dppx)").matches).toBe(true);
});
