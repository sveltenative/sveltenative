import { expect, it } from "vitest";
import { render } from "@sveltenative/core/headless";
import Disabled from "./fixtures/Disabled.svelte";

it("ignores clicks on a disabled control and accepts them once it is enabled again", async () => {
  const app = render(Disabled);
  const target = app.find(
    (element) => element.attributes.get("class") === "target",
  );
  const toggle = app.byText("toggle");

  app.click(target);
  expect(app.text(target)).toBe("0");
  app.click(toggle);
  app.click(target);
  expect(app.text(target)).toBe("1");
  app.click(toggle);
  app.click(target);
  expect(app.text(target)).toBe("1");
  await app.destroy();
});
