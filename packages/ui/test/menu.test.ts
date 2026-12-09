import "./setup.ts";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import MenuItems from "./fixtures/MenuItems.svelte";

it("toggles checkbox and radio items that keep the menu open, unless onSelect cancels", async () => {
  const app = render(MenuItems);
  const byClass = (name: string): ReturnType<typeof app.find> =>
    app.find((element) => element.attributes.get("class") === name);
  const choose = (title: string): void => {
    app.click(byClass("trigger"));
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
