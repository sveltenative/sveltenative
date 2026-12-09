import type { SNElement } from "@sveltenative/core/renderer";
import { installWindow, render } from "@sveltenative/core/headless";
import { afterEach, expect, it } from "vitest";

installWindow();
const { default: Lab } = await import("./Lab.svelte");

type App = ReturnType<typeof render>;
const apps: Array<App> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.destroy();
});

function open(): App {
  const app = render(Lab);
  apps.push(app);
  return app;
}

function byClass(app: App, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function text(app: App, element: SNElement): string {
  return app.text(element).replaceAll(/\s+/g, " ").trim();
}

function select(app: App, title: string): void {
  const [menu] = app.surfaces();
  app.natives.call(
    menu?.handle ?? 0,
    "menu",
    "user-select",
    JSON.stringify({ title }),
  );
  app.settle();
}

it("edits the profile in a native dialog and returns focus to the trigger", async () => {
  const app = open();
  const trigger = byClass(app, "dialog-trigger");
  trigger.focus();
  app.click(trigger);
  await new Promise((resolve) => setTimeout(resolve, 40));
  app.settle();
  expect(app.surfaces().map((surface) => surface.name)).toContain("dialog");
  app.type(byClass(app, "name"), " Byron");
  app.click(byClass(app, "save"));
  expect(text(app, byClass(app, "status"))).toBe("Last action: Saved profile");
  expect(app.text()).toContain("Name: Ada Lovelace Byron");
  expect(app.surfaces().map((surface) => surface.name)).not.toContain("dialog");
  expect(app.focused()).toBe(trigger);
});

it("opens the filters sheet at the first snap point", () => {
  const app = open();
  app.click(byClass(app, "drawer-trigger"));
  const sheet = app.surfaces().find((surface) => surface.name === "sheet");
  expect(sheet?.props).toMatchObject({
    detents: [{ fraction: 0.5 }, { fraction: 1 }],
    selected: 0,
  });
  expect(app.dismiss("outside")).toBe(true);
  expect(app.surfaces().map((surface) => surface.name)).not.toContain("sheet");
});

it("runs native menu selections synchronously", () => {
  const app = open();
  app.click(byClass(app, "menu-trigger"));
  select(app, "Bold");
  app.click(byClass(app, "menu-trigger"));
  select(app, "Large");
  expect(app.text()).toContain("Bold: on, size: large");
  app.openMenu(byClass(app, "area"));
  select(app, "Copy");
  expect(text(app, byClass(app, "status"))).toBe("Last action: Copied");
});
