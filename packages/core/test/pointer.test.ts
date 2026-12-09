import { expect, it } from "vitest";
import type { SNElement } from "@sveltenative/core/renderer";
import { render } from "@sveltenative/core/headless";
import Pointer from "./fixtures/Pointer.svelte";

function byClass(app: ReturnType<typeof render>, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

it("fires pointer and compatibility mouse events around a tap, as a mobile browser does", async () => {
  const app = render(Pointer);
  const field = byClass(app, "field");
  const keep = byClass(app, "keep");
  app.click(field);
  expect(app.focused()).toBe(field);
  app.click(keep);
  expect(app.text(byClass(app, "log"))).toBe(
    "keep:pointerdown keep:pointerup keep:mousedown keep:mouseup keep:click",
  );
  expect(app.focused()).toBe(field);
  app.click(byClass(app, "suppress"));
  app.click(keep);
  expect(app.text(byClass(app, "log"))).toMatch(
    / keep:click keep:pointerdown keep:pointerup keep:click$/,
  );
  await app.destroy();
});
