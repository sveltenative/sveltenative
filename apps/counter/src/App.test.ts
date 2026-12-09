import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

it("counts, and resets only when there is something to reset", async () => {
  const app = render(App);
  const count = app.find(
    (element) =>
      element.attributes.get("class")?.split(" ").includes("count") ?? false,
  );
  const minus = app.byText("−");
  const plus = app.byText("+");
  const reset = app.byText("Reset");

  expect(app.text(count)).toBe("0");
  app.click(reset);
  expect(app.text(count)).toBe("0");

  app.click(plus);
  app.click(plus);
  expect(app.text(count)).toBe("2");
  app.click(reset);
  expect(app.text(count)).toBe("0");

  app.click(minus);
  expect(app.text(count)).toBe("-1");
  await app.destroy();
});
