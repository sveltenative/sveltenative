import "./setup.ts";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import MenuItems from "./fixtures/MenuItems.svelte";

it("toggles checkbox and radio items that keep the menu open, unless onSelect cancels", async () => {
  const app = render(MenuItems);
  const byClass = (name: string): ReturnType<typeof app.find> =>
    app.find((element) => element.attributes.get("class") === name);
  const choose = (title: string): void => {
    if (app.surfaces().length === 0) app.click(byClass("trigger"));
    const [menu] = app.surfaces();
    app.natives.call(
      menu?.handle ?? 0,
      "menu",
      "user-select",
      JSON.stringify({ title }),
    );
    app.settle();
  };
  for (const title of ["Wrap", "Grid", "Locked", "Small"]) choose(title);
  expect(app.text(byClass("state")).trim().split(/\s+/)).toEqual([
    "true",
    "true",
    "false",
    "small",
  ]);
  await app.destroy();
});

it("keeps the native menu open and updates it when an item keeps it open, as Bits UI does", async () => {
  const app = render(MenuItems);
  const trigger = app.find(
    (element) => element.attributes.get("class") === "trigger",
  );
  const pick = (title: string): void => {
    const [menu] = app.surfaces();
    app.natives.call(
      menu?.handle ?? 0,
      "menu",
      "user-select",
      JSON.stringify({ title }),
    );
    app.settle();
  };
  const entry = (title: string): unknown =>
    (app.surfaces()[0]?.items as Array<{ title: string }> | null)?.find(
      (item) => item.title === title,
    );
  app.click(trigger);
  pick("Wrap");
  expect(app.surfaces()).toHaveLength(1);
  expect(trigger.attributes.get("data-state")).toBe("open");
  expect(entry("Wrap")).toMatchObject({ checked: true });
  pick("Locked");
  expect(app.surfaces()).toHaveLength(1);
  pick("Small");
  expect(entry("Small")).toMatchObject({ checked: true });
  pick("Reset");
  expect(app.surfaces()).toHaveLength(0);
  expect(trigger.attributes.get("data-state")).toBe("closed");
  await app.destroy();
});
