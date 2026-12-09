import { expect, it } from "vitest";
import type { SNElement } from "@sveltenative/core/renderer";
import { render } from "@sveltenative/core/headless";
import { document } from "@sveltenative/core/renderer";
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
    "keep:pointerdown keep:touchstart keep:pointerup keep:touchend keep:mousedown keep:mouseup keep:click",
  );
  const rect = app.rect(keep);
  expect(app.text(byClass(app, "at"))).toBe(
    `${rect.x + rect.width / 2},${rect.y + rect.height / 2},${rect.x + rect.width / 2}`,
  );
  expect(app.focused()).toBe(field);
  app.click(byClass(app, "suppress"));
  app.click(keep);
  expect(app.text(byClass(app, "log"))).toMatch(
    / keep:click keep:pointerdown keep:touchstart keep:pointerup keep:touchend keep:click$/,
  );
  expect(document.elementFromPoint(rect.x + 1, rect.y + 1)).toBe(keep);
  app.click(byClass(app, "cancel"));
  expect(app.text(byClass(app, "log"))).not.toContain("cancel:click");
  await app.destroy();
});

it("reports touch coordinates while a finger drags", async () => {
  const app = render(Pointer);
  app.drag(byClass(app, "pad"), [
    { x: 10, y: 20 },
    { x: 30, y: 25 },
    { x: 50, y: 30 },
  ]);
  expect(app.text(byClass(app, "moves"))).toBe(
    "touch:30,25 touch:30,1 touch:50,30 touch:50,1 end:0,1",
  );
  await app.destroy();
});
