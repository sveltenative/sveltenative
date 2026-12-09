import "./setup.ts";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import Aliased from "./fixtures/Aliased.svelte";

it("resolves bits-ui and vaul-svelte to the native components on native and keeps the rest", async () => {
  const app = render(Aliased);
  const content = app.find(
    (element) => element.attributes.get("class") === "aliased",
  );
  expect(content.attributes.get("data-sveltenative-surface")).toBe("fill");
  expect(app.surfaces()[0]?.name).toBe("dialog");
  expect(
    app.find((element) => element.attributes.get("class") === "drawer").tag,
  ).toBe("button");
  expect(
    app
      .find((element) => element.attributes.get("class") === "select")
      .attributes.get("data-select-trigger"),
  ).toBe("");
  await app.destroy();
});
