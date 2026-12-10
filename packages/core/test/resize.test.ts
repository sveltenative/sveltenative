import { expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Resize from "./fixtures/Resize.svelte";

installWindow();

it("fires resize on the window when the viewport changes", () => {
  const app = render(Resize, { viewport: { width: 390, height: 844 } });
  expect(app.text()).toBe("390 0");
  app.resize({ width: 402, height: 874 });
  app.settle();
  expect(app.text()).toBe("402 1");
  app.resize({ width: 402, height: 874 });
  app.settle();
  expect(app.text()).toBe("402 1");
});
