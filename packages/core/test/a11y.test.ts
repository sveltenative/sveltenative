import { expect, it } from "vitest";
import type { AXNode } from "@sveltenative/core/a11y";
import type { SNElement } from "@sveltenative/core/renderer";
import { walk } from "@sveltenative/core/a11y";
import { render } from "@sveltenative/core/headless";
import A11y from "./fixtures/A11y.svelte";

type App = ReturnType<typeof render>;

function byClass(app: App, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function named(root: AXNode, role: string, name: string): AXNode {
  for (const node of walk(root)) {
    if (node.role === role && node.name === name) return node;
  }
  throw new Error(`no ${role} named ${name}`);
}

it("exposes roles, names, states, and viewport rects on the headless host", async () => {
  const app = render(A11y);
  const root = app.a11y();
  expect(root.role).toBe("RootWebArea");
  const save = named(root, "button", "Save 0");
  expect(save.focusable).toBe(true);
  expect(save.rect?.width).toBeGreaterThan(0);
  const volume = named(root, "slider", "Volume");
  expect([volume.valuemin, volume.valuemax, volume.valuenow]).toEqual([
    0, 10, 4,
  ]);
  expect(named(root, "button", "Menu").expanded).toBe(false);
  expect(named(root, "DisclosureTriangle", "More").expanded).toBe(false);
  const texts = [...walk(root)].map((node) => node.name);
  expect(texts).not.toContain("Hidden body");
  await app.destroy();
});

it("clicks like a Chromium accessibility action without moving focus", async () => {
  const app = render(A11y);
  const field = byClass(app, "field");
  app.click(field);
  expect(app.act(byClass(app, "save"), "click")).toBe(true);
  expect(app.text(byClass(app, "log"))).toBe(
    "pointerdown mousedown pointerup mouseup click",
  );
  expect(app.focused()).toBe(field);
  expect(named(app.a11y(), "button", "Save 1")).toBeDefined();
  await app.destroy();
});

it("steps ranges, sets values, and toggles disclosure", async () => {
  const app = render(A11y);
  expect(app.act(byClass(app, "volume"), "increment")).toBe(true);
  expect(app.text(byClass(app, "volume-value"))).toBe("5");
  expect(app.text(byClass(app, "log"))).toBe("input change");
  expect(app.act(byClass(app, "field"), "setValue", "typed")).toBe(true);
  expect(app.text(byClass(app, "note"))).toBe("typed");
  const summary = byClass(app, "more").firstElementChild;
  if (summary == null) throw new Error("summary missing");
  expect(app.act(summary, "expand")).toBe(true);
  expect(named(app.a11y(), "DisclosureTriangle", "More").expanded).toBe(true);
  expect(app.act(summary, "expand")).toBe(false);
  await app.destroy();
});

it("reports only changed nodes after an update", async () => {
  const app = render(A11y);
  expect(app.a11yChanges().full).toBe(true);
  expect(app.a11yChanges().nodes.size).toBe(0);
  const menu = byClass(app, "menu");
  app.act(menu, "expand");
  const update = app.a11yChanges();
  expect(update.full).toBe(false);
  expect([...update.nodes.values()].map((node) => node.role)).toEqual([
    "button",
  ]);
  expect(update.nodes.get(menu.nodeId)?.expanded).toBe(true);
  await app.destroy();
});

it("orders focus like sequential navigation in Chromium", async () => {
  const app = render(A11y);
  expect(
    app
      .focusOrder()
      .map((element) => element.attributes.get("class") ?? element.tag),
  ).toEqual(["field", "save", "volume", "menu", "summary"]);
  await app.destroy();
});

it("names the element each platform screen reader presents", async () => {
  const app = render(A11y);
  const root = app.a11y();
  expect(named(root, "button", "Save 0").kind).toBe("button");
  expect(named(root, "slider", "Volume").kind).toBe("adjustable");
  expect(named(root, "textbox", "Field").kind).toBe("textField");
  expect(named(root, "StaticText", "4").kind).toBe("text");
  expect(root.kind).toBeUndefined();
  await app.destroy();
});

it("moves focus in the core's focus order with Tab and marks it focus-visible", async () => {
  const app = render(A11y);
  expect(app.tab()).toBe(true);
  expect(app.focused()).toBe(byClass(app, "field"));
  expect(app.tab()).toBe(true);
  const save = byClass(app, "save");
  expect(app.focused()).toBe(save);
  expect(save.matches(":focus-visible")).toBe(true);
  expect(app.tab(true)).toBe(true);
  expect(app.focused()).toBe(byClass(app, "field"));
  await app.destroy();
});

it("sends Escape to the focused element", async () => {
  const app = render(A11y);
  const save = byClass(app, "save");
  const keys: Array<string> = [];
  save.addEventListener("keydown", (event) => {
    keys.push(String(Reflect.get(event, "key")));
    event.preventDefault();
  });
  app.act(save, "focus");
  expect(app.act(save, "escape")).toBe(true);
  expect(keys).toEqual(["Escape"]);
  await app.destroy();
});
