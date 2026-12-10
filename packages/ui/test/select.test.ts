import "./setup.ts";
import type { SNElement } from "@sveltenative/core/internal/renderer";
import { render } from "@sveltenative/core/headless";
import { afterEach, expect, it } from "vitest";
import Select from "./fixtures/Select.svelte";

type App = ReturnType<typeof render>;
const apps: Array<App> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.destroy();
});

function open(): App {
  const app = render(Select);
  apps.push(app);
  return app;
}

function byClass(target: App, name: string): SNElement {
  return target.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function text(target: App, name: string): string {
  return target.text(byClass(target, name)).replaceAll(/\s+/g, " ").trim();
}

function select(target: App, title: string): void {
  target.natives.call(
    target.surfaces()[0]?.handle ?? 0,
    "menu",
    "user-select",
    JSON.stringify({ title }),
  );
  target.settle();
}

it("presents a single select as a native radio menu anchored to its trigger", () => {
  const target = open();
  const trigger = byClass(target, "fruit-trigger");
  expect(trigger.attributes.get("role")).toBe("combobox");
  expect(trigger.attributes.get("aria-haspopup")).toBe("listbox");
  expect(text(target, "fruit-value")).toBe("Apple");
  target.click(trigger);
  const [menu] = target.surfaces();
  expect(menu?.name).toBe("menu");
  expect(menu?.props.anchor).toBe(trigger.nodeId);
  expect(menu?.items).toMatchObject([
    {
      kind: "section",
      title: "Fruits",
      children: [
        { kind: "radio", title: "Apple", checked: true },
        { kind: "radio", title: "Banana", checked: false },
        { kind: "radio", title: "Cherry", disabled: true },
      ],
    },
  ]);
  expect(trigger.attributes.get("aria-expanded")).toBe("true");
  select(target, "Banana");
  expect(text(target, "state")).toBe("banana none banana");
  expect(text(target, "fruit-value")).toBe("Banana");
  expect(trigger.attributes.get("aria-expanded")).toBe("false");
  const input = target.find(
    (element) =>
      element.tag === "input" && element.attributes.get("name") === "fruit",
  );
  expect(input.attributes.get("value")).toBe("banana");
});

it("does not deselect the chosen value of a single select", () => {
  const target = open();
  target.click(byClass(target, "fruit-trigger"));
  select(target, "Apple");
  expect(text(target, "state")).toBe("apple none -");
});

it("toggles values of a multiple select as native checkbox items", () => {
  const target = open();
  const trigger = byClass(target, "toppings-trigger");
  expect(trigger.attributes.has("data-placeholder")).toBe(true);
  expect(text(target, "toppings-value")).toBe("No toppings");
  target.click(trigger);
  expect(target.surfaces()[0]?.items).toMatchObject([
    { kind: "checkbox", title: "Nuts", checked: false },
    { kind: "checkbox", title: "Honey", checked: false },
  ]);
  select(target, "Nuts");
  expect(target.surfaces()[0]?.items).toMatchObject([
    { title: "Nuts", checked: true },
    { title: "Honey", checked: false },
  ]);
  select(target, "Honey");
  expect(text(target, "state")).toBe("apple nuts+honey -");
  expect(text(target, "toppings-value")).toBe("Nuts, Honey");
  expect(trigger.attributes.has("data-placeholder")).toBe(false);
  select(target, "Nuts");
  expect(text(target, "state")).toBe("apple honey -");
});
