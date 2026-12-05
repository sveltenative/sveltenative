import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LayoutStyle } from "../src/tailwind/layout-encoding.ts";
import type { MirrorNode } from "../src/test-host.ts";
import { goto } from "../src/kit/navigation.ts";
import Router from "../src/kit/Router.svelte";
import { presentations } from "../src/present/index.ts";
import { toast } from "../src/sonner/index.ts";
import { encodeLayout } from "../src/tailwind/layout-encoding.ts";
import {
  byTestId,
  dispatch,
  findAll,
  mountComponent,
  reset,
  settle,
} from "./bridge.ts";
import Presented from "./components/Presented.svelte";
import Toasts from "./components/Toasts.svelte";

const src = path.resolve(import.meta.dirname, "../src");

function box(style: LayoutStyle): Array<unknown> {
  return Object.values(encodeLayout(style))
    .toSorted((a, b) => Number(a[0]) - Number(b[0]))
    .flat();
}

const cover = {
  position: "absolute",
  "inset-top": 0,
  "inset-start": 0,
  "inset-bottom": 0,
  "inset-end": 0,
};

function layout(node: MirrorNode | null | undefined): unknown {
  return node?.attributes.get("boxstyle");
}

let unmount: (() => void) | undefined;

async function render(
  component: Parameters<typeof mountComponent>[0],
  props: Record<string, unknown> = {},
): Promise<void> {
  unmount = mountComponent(component, props);
  flushSync();
  await settle();
}

beforeEach(() => {
  reset();
});

afterEach(() => {
  for (const presentation of presentations.stack.toReversed())
    presentation.close();
  toast.dismiss();
  flushSync();
  unmount?.();
  unmount = undefined;
});

describe("the library's components", () => {
  it("style their elements without Tailwind classes, which apps don't generate for node_modules", () => {
    const found: Array<string> = [];
    const files = globSync("**/*.svelte", { cwd: src });
    for (const file of files) {
      if (file.startsWith(`dom${path.sep}`)) continue;
      const markup = readFileSync(path.join(src, file), "utf8").replaceAll(
        /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g,
        (block) => block.replaceAll(/[^\n]/g, ""),
      );
      const lines = markup.split("\n");
      for (const [index, line] of lines.entries())
        if (/\sclass[=:]/.test(line)) found.push(`src/${file}:${index + 1}`);
    }
    expect(found).toEqual([]);
  });
});

describe("the library's layers, built without the tailwind() plugin", () => {
  it("lay Presenter's scrim and dialog over the Presenter's parent", async () => {
    await render(Presented);
    dispatch(byTestId("open"), "click");
    flushSync();
    await settle();
    const scrim = findAll("div").find((node) =>
      node.attributes.has("background"),
    );
    expect(layout(scrim?.parent)).toEqual(box(cover));
    expect(layout(scrim)).toEqual(box(cover));
    expect(layout(byTestId("first")?.parent)).toEqual(
      box({
        display: "flex",
        ...cover,
        "flex-direction": "column",
        "justify-content": "center",
        "align-items": "center",
      }),
    );
  });

  it("lay Toaster over its parent, with stacked toasts sharing one grid cell", async () => {
    await render(Toasts);
    toast("first");
    toast("second");
    flushSync();
    await settle();
    expect(layout(findAll("div")[0])).toEqual(
      box({
        display: "flex",
        ...cover,
        "flex-direction": "column",
        "padding-top": 8,
        "padding-start": 8,
        "padding-bottom": 8,
        "padding-end": 8,
      }),
    );
    const items = findAll("div").filter(
      (node) => node.attributes.get("scaleanchor") != null,
    );
    expect(items).toHaveLength(2);
    for (const item of items)
      expect(layout(item)).toEqual(
        box({
          display: "flex",
          "align-items": "center",
          "grid-row-start": 1,
          "grid-column-start": 1,
        }),
      );
    expect(
      findAll("div").filter((node) => node.attributes.get("grow") === true),
    ).not.toHaveLength(0);
  });

  it("lay a fade route's screen over the router's full-size frame", async () => {
    await render(Router, { transition: "fade" });
    await goto("/items/2");
    flushSync();
    await settle();
    const screen = findAll("div").find(
      (node) => node.attributes.get("transition") === "opacity",
    );
    expect(layout(screen?.parent)).toEqual(
      box({ position: "relative", width: "100%", height: "100%" }),
    );
    expect(layout(screen)).toEqual(
      box({
        display: "flex",
        ...cover,
        "flex-direction": "column",
        "justify-content": "center",
      }),
    );
  });
});
