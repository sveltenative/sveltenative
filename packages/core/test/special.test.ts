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

it("routes window, document, and body handlers, size bindings, and on: directives, sets the title from head, and runs transitions", async () => {
  const app = render(Special);
  expect(document.title).toBe("0 keys");
  app.press(byClass(app, "field"), "a");
  expect(app.text(byClass(app, "keys"))).toBe("document:a,body:a,window:a");
  app.settle();
  expect(document.title).toBe("3 keys");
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
  const full = app.rect(byClass(app, "panel")).height;
  app.click(byClass(app, "toggle"));
  app.advance(100);
  expect(app.text(byClass(app, "panel"))).toBe("open");
  expect(app.rect(byClass(app, "panel")).height).toBeGreaterThan(0);
  expect(app.rect(byClass(app, "panel")).height).toBeLessThan(full);
  app.advance(400);
  expect(app.text()).not.toContain("open");
  app.click(byClass(app, "toggle"));
  app.advance(100);
  const shown = app.byText("shown");
  expect(Number(app.style(shown, "opacity"))).toBeGreaterThan(0);
  expect(Number(app.style(shown, "opacity"))).toBeLessThan(1);
  app.advance(400);
  expect(app.style(shown, "opacity")).toBe("1");
  expect(app.text(byClass(app, "panel"))).toBe("open");
  await app.destroy();
});

it("reports what native platforms ignore", () => {
  const rewritten = rewriteBindings(
    '<svelte:window onresize={() => {}} bind:scrollY={y} bind:this={w} />\n<svelte:head><title>x</title><meta name="a" /><style>p {}</style>{@html head}</svelte:head>',
    "Page.svelte",
  );
  expect(rewritten?.dropped).toEqual([
    "svelte:window bind:this",
    "<svelte:head> <style>",
    "<svelte:head> {@html}",
  ]);
  expect(rewritten?.code).not.toContain("@html");
  expect(rewritten?.code).toContain(
    '{#if ((document.title = ["x"].join("")), false)}{/if}',
  );
  expect(rewritten?.code).toContain('__sn_on(window, "resize"');
  expect(rewritten?.code).toContain("y = window.scrollY");
});
