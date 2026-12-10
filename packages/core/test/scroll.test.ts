import { expect, it } from "vitest";
import { document } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

it("scrolls every scroll container around the element into view", async () => {
  const app = render(Counter, { viewport: { width: 390, height: 844 } });
  const box = document.createElement("div");
  box.innerHTML =
    '<div style="height: 2000px"></div><div class="inner" style="height: 200px; overflow-y: auto"><div style="height: 1000px"></div><p class="target" style="height: 40px; margin: 0">Target</p><div style="height: 1000px"></div></div><div style="height: 2000px"></div>';
  document.body.append(box);
  const inner = app.find((element) => element.className === "inner");
  const target = app.find((element) => element.className === "target");
  const top = (): number => Math.round(target.getBoundingClientRect().top);

  target.scrollIntoView();
  app.settle();
  expect(inner.scrollTop).toBe(1000);
  expect(top()).toBe(0);

  target.scrollIntoView({ block: "center" });
  app.settle();
  expect(top()).toBe(402);
  expect(Math.round(inner.getBoundingClientRect().top)).toBe(322);

  target.scrollIntoView({ block: "nearest" });
  app.settle();
  expect(top()).toBe(402);

  target.scrollIntoView(false);
  app.settle();
  expect(top()).toBe(804);
  box.remove();
  await app.destroy();
});
