import { expect, it } from "vitest";
import type { AXNode } from "@sveltenative/core/a11y";
import type { SNElement } from "@sveltenative/core/renderer";
import { walk } from "@sveltenative/core/a11y";
import { render } from "@sveltenative/core/headless";
import Generated from "./fixtures/Generated.svelte";

type App = ReturnType<typeof render>;

function byClass(app: App, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function markers(root: AXNode): Array<string> {
  const out: Array<string> = [];
  for (const node of walk(root))
    if (node.role === "ListMarker") out.push(node.name ?? "");
  return out;
}

function texts(root: AXNode): Array<string> {
  const out: Array<string> = [];
  for (const node of walk(root))
    if (node.role === "StaticText") out.push(node.name ?? "");
  return out;
}

it("renumbers list markers when items come and go", async () => {
  const app = render(Generated);
  expect(markers(app.a11y())).toEqual(["1. ", "2. ", "3. "]);
  app.click(byClass(app, "add"));
  expect(markers(app.a11y())).toEqual(["1. ", "2. ", "3. ", "4. "]);
  app.click(byClass(app, "remove"));
  app.click(byClass(app, "remove"));
  expect(markers(app.a11y())).toEqual(["1. ", "2. "]);
  await app.destroy();
});

it("updates attr() content and resolves Tailwind's content variable", async () => {
  const app = render(Generated);
  expect(texts(app.a11y())).toContain("First: ");
  const before = app.pseudo(byClass(app, "label"), "::before");
  expect(before).not.toBeNull();
  app.click(byClass(app, "rename"));
  expect(texts(app.a11y())).toContain("Second: ");
  expect(app.pseudo(byClass(app, "label"), "::before")).toBe(before);
  const tw = byClass(app, "tw");
  const empty = app.pseudo(tw, "::after");
  expect(empty).not.toBeNull();
  expect(app.core.rect(empty ?? 0)?.[2]).toBe(0);
  app.click(byClass(app, "grow"));
  expect(texts(app.a11y())).toContain("!");
  await app.destroy();
});

it("lays out generated boxes and hit tests them to the originating element", async () => {
  const app = render(Generated);
  const wide = byClass(app, "wide");
  const before = app.pseudo(wide, "::before");
  const [x = 0, y = 0, width = 0, height = 0] =
    app.core.rect(before ?? 0) ?? [];
  expect(height).toBe(40);
  expect(app.rect(wide).height).toBe(56);
  expect(app.core.hitTest(x + width / 2, y + height / 2)).toBe(wide.nodeId);
  await app.destroy();
});

it("hides closed details content and shows it when opened", async () => {
  const app = render(Generated);
  const secret = byClass(app, "secret");
  expect(app.rect(secret).height).toBe(0);
  app.click(byClass(app, "toggle"));
  expect(app.rect(secret).height).toBeGreaterThan(0);
  await app.destroy();
});
