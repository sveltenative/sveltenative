import { expect, it } from "vitest";
import type { SNElement } from "@sveltenative/core/renderer";
import { rewriteBindings } from "#bind";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Special from "./fixtures/Special.svelte";

installWindow();

function byClass(app: ReturnType<typeof render>, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

it("routes window, document, and body handlers, size bindings, and on: directives, and drops head and transitions", async () => {
  const app = render(Special);
  app.press(byClass(app, "field"), "a");
  expect(app.text(byClass(app, "keys"))).toBe("document:a,body:a,window:a");
  expect(Number(app.text(byClass(app, "width")))).toBeGreaterThan(0);
  await Promise.resolve();
  app.settle();
  expect(app.text(byClass(app, "height"))).toBe("37");
  app.click(byClass(app, "grow"));
  await Promise.resolve();
  app.settle();
  expect(app.text(byClass(app, "height"))).toBe("50");
  expect(app.text(byClass(app, "probe"))).toBe("true");
  app.click(byClass(app, "emit"));
  expect(app.text(byClass(app, "counts"))).toBe("7");
  expect(app.text(byClass(app, "emitted"))).toBe("1");
  app.click(byClass(app, "toggle"));
  expect(app.text()).not.toContain("open");
  app.click(byClass(app, "toggle"));
  expect(app.text(byClass(app, "panel"))).toBe("open");
  await app.destroy();
});

it("reports what native platforms ignore", () => {
  const rewritten = rewriteBindings(
    "<svelte:window onresize={() => {}} bind:scrollY={y} bind:this={w} />\n<svelte:head><title>x</title></svelte:head>",
    "Page.svelte",
  );
  expect(rewritten?.dropped).toEqual([
    "svelte:window bind:this",
    "<svelte:head>",
  ]);
  expect(rewritten?.code).toContain('__sn_on(window, "resize"');
  expect(rewritten?.code).toContain("y = window.scrollY");
});
