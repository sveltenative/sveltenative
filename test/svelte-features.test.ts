import { flushSync } from "svelte";
import { compile } from "svelte/compiler";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseHtml } from "@sveltenative/core/html";
import { rewriteMarkup } from "@sveltenative/core/preprocess";
import { byTestId, dispatch, mountComponent, settle } from "./bridge.ts";
import Action from "./components/features/Action.svelte";
import Awaiting from "./components/features/Awaiting.svelte";
import Boundary from "./components/features/Boundary.svelte";
import BoundNodes from "./components/features/BoundNodes.svelte";
import Dynamic from "./components/features/Dynamic.svelte";
import HtmlString from "./components/features/HtmlString.svelte";
import Motion from "./components/features/Motion.svelte";
import Runes from "./components/features/Runes.svelte";
import Styled from "./components/features/Styled.svelte";
import Window from "./components/features/Window.svelte";

let unmount: (() => void) | undefined;

async function mount(
  component: Parameters<typeof mountComponent>[0],
  props: Record<string, unknown> = {},
): Promise<void> {
  unmount = mountComponent(component, props);
  flushSync();
  await settle();
}

function attributes(id: string): Record<string, unknown> {
  return Object.fromEntries(byTestId(id)?.attributes ?? []);
}

function text(id: string): string | undefined {
  return byTestId(id)?.children[0]?.text;
}

function rejects(source: string): string {
  try {
    rewriteMarkup(source, "A.svelte");
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 5));
  flushSync();
  await settle();
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe("transitions and animations", () => {
  it("map svelte/transition directives to native transitions with their timing", async () => {
    await mount(Motion);
    expect(attributes("fade")).toMatchObject({
      transition: "opacity",
      animation: { type: "linear", duration: 400 },
    });
    expect(attributes("fly")).toMatchObject({
      in: [{ move: "bottom" }, "opacity"],
      out: "opacity",
      animation: { type: "easeOut", duration: 300 },
    });
    expect(attributes("fly-left")).toMatchObject({
      transition: { move: "leading" },
      animation: { type: "easeOut", duration: 400 },
    });
    expect(attributes("scale")).toMatchObject({
      transition: ["scale", "opacity"],
      animation: { type: "easeIn", duration: 400, delay: 50 },
    });
    expect(attributes("scale-from")).toMatchObject({ in: { scale: 0.9 } });
    expect(attributes("slide")).toMatchObject({
      out: [{ move: "leading" }, "opacity"],
    });
    expect(attributes("blur")).toMatchObject({
      transition: "blur",
      animation: "bouncy",
    });
  });

  it("animates a keyed each block's reordering on the element around it", async () => {
    await mount(Motion);
    expect(attributes("list")).toMatchObject({
      animated: "",
      animation: { type: "easeOut", duration: 200 },
    });
    expect(byTestId("list")?.children.map((child) => child.name)).toEqual([
      "div",
      "div",
      "div",
    ]);
  });

  it("rejects transitions and animations that have no native equivalent", () => {
    expect(
      rejects(
        '<script>import { draw } from "svelte/transition";</script><svg transition:draw></svg>',
      ),
    ).toBe(
      "A.svelte:1:64: transition:draw has no native equivalent, and Svelte's own version reads getComputedStyle, which native apps don't have. Use fade, fly, scale, slide, or blur from svelte/transition, a transition function of your own, or the transition attribute, which takes opacity, scale, slide, blur, move, and push.",
    );
    expect(
      rejects(
        '<script>import { fade } from "svelte/transition";</script><span transition:fade>x</span>',
      ),
    ).toContain(
      "transition:fade becomes a native transition only on an element such as div",
    );
    expect(
      rejects(
        "<script>function wipe() { return {}; }</script><div in:wipe><p>x</p></div>",
      ),
    ).toBe("");
    expect(
      rejects(
        '<script>import { flip } from "svelte/animate";</script>{#each items as item (item)}<div animate:spin>{item}</div>{/each}',
      ),
    ).toContain(
      "animate:spin has no native equivalent. Use flip from svelte/animate, or set animated on the element around the {#each} block.",
    );
    expect(
      rejects(
        '<script>import { flip } from "svelte/animate";</script>{#each items as item (item)}<div animate:flip>{item}</div>{/each}',
      ),
    ).toContain(
      "animate:flip needs an element around its {#each} block, such as a div or a list.",
    );
  });
});

describe("legacy Svelte 4 syntax", () => {
  it("fails at compile time with the runes way to write it", () => {
    const cases: Array<[string, string]> = [
      [
        "<script>export let a;</script>",
        "1:9: `export let` is Svelte 4 syntax",
      ],
      [
        "<script>export var a;</script>",
        "1:9: `export let` is Svelte 4 syntax",
      ],
      ["<script>\n$: b = 2;</script>", "2:1: `$:` is Svelte 4 syntax"],
      ["<p><slot /></p>", "1:4: <slot> is Svelte 4 syntax"],
      ['<p><slot name="x" /></p>', "1:4: <slot> is Svelte 4 syntax"],
      [
        '<Card><p slot="header">Hi</p></Card>',
        '1:10: slot="header" is Svelte 4 syntax',
      ],
      ["<List let:item>{item}</List>", "1:7: let:item is Svelte 4 syntax"],
      [
        '<Card><svelte:fragment slot="x">a</svelte:fragment></Card>',
        "1:7: <svelte:fragment> is Svelte 4 syntax",
      ],
      ["<p>{$$props.a}</p>", "1:5: $$props is Svelte 4 syntax"],
      ["<p {...$$restProps}></p>", "1:8: $$restProps is Svelte 4 syntax"],
      ["{#if $$slots.default}x{/if}", "1:6: $$slots is Svelte 4 syntax"],
      [
        '<script>import { beforeUpdate } from "svelte";</script>',
        "1:18: beforeUpdate is Svelte 4 syntax",
      ],
      [
        '<script>import { afterUpdate } from "svelte";</script>',
        "1:18: afterUpdate is Svelte 4 syntax",
      ],
      [
        '<script>import { createEventDispatcher } from "svelte";</script>',
        "1:18: createEventDispatcher is Svelte 4 syntax",
      ],
      [
        "<svelte:component this={View} />",
        "1:1: <svelte:component> is Svelte 4 syntax",
      ],
      ["{#if a}<svelte:self />{/if}", "1:8: <svelte:self> is Svelte 4 syntax"],
      [
        "<svelte:options runes={false} />",
        "1:1: <svelte:options runes={false} /> turns off runes mode",
      ],
    ];
    for (const [source, message] of cases)
      expect(rejects(source)).toContain(`A.svelte:${message}`);
    expect(rejects("<script>export let a;</script>")).toBe(
      "A.svelte:1:9: `export let` is Svelte 4 syntax, and Svelte Native supports only Svelte 5 runes mode. Declare props with let { name } = $props().",
    );
  });

  it("leaves runes code and Svelte Native's own slot attribute alone", () => {
    const allowed = [
      "<script>let { a, ...rest } = $props(); const b = $derived(a * 2);</script><p {...rest}>{b}</p>",
      "<script>export const version = 1; export function reset() {}</script>",
      '<script>import { onMount, tick } from "svelte";</script>',
      '<sn-context-menu><div slot="preview"><p>Hi</p></div></sn-context-menu>',
      "{#snippet row(item)}<p>{item}</p>{/snippet}<List {row} />",
      "<p>Costs $: 4</p>",
      "<svelte:options runes />",
    ];
    for (const source of allowed) expect(rejects(source)).toBe("");
  });
});

describe("features that need the DOM", () => {
  it("fail at compile time with the native alternative", () => {
    expect(rejects("<svelte:window onscroll={() => {}} />")).toBe(
      "A.svelte:1:16: <svelte:window> supports onresize, onkeydown, onkeyup, bind:innerWidth, bind:innerHeight, bind:online, and bind:devicePixelRatio, not onscroll. For scrolling, use onscrollend or bind:scrollid on a scrolling div or sn-list.",
    );
    expect(rejects("<svelte:window bind:scrollY={y} />")).toContain(
      "not bind:scrollY.",
    );
    expect(rejects("<svelte:window {...handlers} />")).toContain(
      "not a spread.",
    );
    expect(
      rejects("<svelte:document onvisibilitychange={() => {}} />"),
    ).toContain("<svelte:document> needs the DOM. For app lifecycle events");
    expect(rejects("<svelte:body onclick={() => {}} />")).toContain(
      "<svelte:body> needs the DOM. Put onclick or another handler on an element instead.",
    );
    expect(rejects("<button on:click={save}>Save</button>")).toBe(
      "A.svelte:1:9: on:click is Svelte 4 syntax, and Svelte Native supports only Svelte 5 runes mode. Write onclick={handler} on an element or <svelte:window>, and pass a callback prop such as onclick to a component instead of dispatching a component event.",
    );
    expect(rejects("<Row on:select />")).toContain(
      "A.svelte:1:6: on:select is Svelte 4 syntax",
    );
    expect(
      rejects("<p>Hi</p>\n<svelte:window on:resize={measure} />"),
    ).toContain("A.svelte:2:16: on:resize is Svelte 4 syntax");
    expect(rejects("<svg bind:this={chart}></svg>")).toBe("");
    expect(rejects("<p bind:this={paragraph}>Hi</p>")).toBe("");
    expect(rejects("<div bind:this={label}>Hi</div>")).toBe("");
    expect(() =>
      compile("<script>$host();</script>", {
        experimental: { customRenderer: "@sveltenative/core/renderer" },
      }),
    ).toThrow(
      "`$host()` can only be used inside custom element component instances",
    );
  });
});

describe("features that work", () => {
  it("parses {@html} strings into markup tags and drops what isn't safe", () => {
    expect(
      parseHtml(
        '<p class="lead">Fish &amp; chips&nbsp;&#x2014; <b>now</b><p>Next<script>alert(1)</script>',
      ),
    ).toEqual([
      {
        tag: "p",
        attributes: { class: "lead" },
        children: [
          "Fish & chips\u{A0}\u{2014} ",
          { tag: "b", attributes: {}, children: ["now"] },
        ],
      },
      { tag: "p", attributes: {}, children: ["Next"] },
    ]);
    expect(
      parseHtml(
        '<a href="javascript:alert(1)" onclick="x()" title="t">link</a><a href="https://svelte.dev">ok</a>',
      ),
    ).toEqual([
      { tag: "a", attributes: { title: "t" }, children: ["link"] },
      {
        tag: "a",
        attributes: { href: "https://svelte.dev" },
        children: ["ok"],
      },
    ]);
    expect(
      parseHtml(
        "<ul>\n  <li>One<li>Two</ul><custom>kept <i>text</i></custom><!-- note --><br/>",
      ),
    ).toEqual([
      {
        tag: "ul",
        attributes: {},
        children: [
          { tag: "li", attributes: {}, children: ["One"] },
          { tag: "li", attributes: {}, children: ["Two"] },
        ],
      },
      "kept ",
      { tag: "i", attributes: {}, children: ["text"] },
      { tag: "br", attributes: {}, children: [] },
    ]);
    expect(
      parseHtml(
        '<p zindex="9" position="absolute" offset="1" overlay="x" ios:rotor="y" animation="z" padding="4" class="c" title="t" aria-label="l" data-k="v">x</p>',
      ),
    ).toEqual([
      {
        tag: "p",
        attributes: {
          class: "c",
          title: "t",
          "aria-label": "l",
          "data-k": "v",
        },
        children: ["x"],
      },
    ]);
    expect(
      parseHtml(
        '<svg width="24" height="24" opacity="1"><rect width="18" height="18" opacity=".5" colspan="2"/></svg><img src="a.png" width="10" height="20"><table><tr><td colspan="2" width="5">x</td></tr></table>',
      ),
    ).toEqual([
      {
        tag: "svg",
        attributes: { width: "24", height: "24", opacity: "1" },
        children: [
          {
            tag: "rect",
            attributes: { width: "18", height: "18", opacity: ".5" },
            children: [],
          },
        ],
      },
      {
        tag: "img",
        attributes: { src: "a.png", width: "10", height: "20" },
        children: [],
      },
      {
        tag: "table",
        attributes: {},
        children: [
          {
            tag: "tr",
            attributes: {},
            children: [
              { tag: "td", attributes: { colspan: "2" }, children: ["x"] },
            ],
          },
        ],
      },
    ]);
    expect(
      parseHtml('<svg viewBox="0 0 24 24"><path d="M0 0h24"/></svg>'),
    ).toEqual([
      {
        tag: "svg",
        attributes: { viewBox: "0 0 24 24" },
        children: [{ tag: "path", attributes: { d: "M0 0h24" }, children: [] }],
      },
    ]);
  });

  it("keeps {@html} whitespace between inline tags but not between blocks", () => {
    expect(parseHtml("<b>Hello</b> <i>world</i>")).toEqual([
      { tag: "b", attributes: {}, children: ["Hello"] },
      " ",
      { tag: "i", attributes: {}, children: ["world"] },
    ]);
    expect(parseHtml("<p>One</p>\n<p>Two</p>\n")).toEqual([
      { tag: "p", attributes: {}, children: ["One"] },
      { tag: "p", attributes: {}, children: ["Two"] },
    ]);
  });

  it("removes {@html} URLs whose scheme hides behind control characters", () => {
    expect(
      parseHtml(
        '<a href="java&#9;script:alert(1)">a</a><a href="&#1;javascript:alert(1)">b</a><a href=" JaVa\nScRiPt:alert(1)">c</a><img src="data:image/png;base64,AA">',
      ),
    ).toEqual([
      { tag: "a", attributes: {}, children: ["a"] },
      { tag: "a", attributes: {}, children: ["b"] },
      { tag: "a", attributes: {}, children: ["c"] },
      { tag: "img", attributes: {}, children: [] },
    ]);
    expect(
      parseHtml('<a href="myapp://item/1">a</a><a href="other:x">b</a>', {
        schemes: ["MyApp"],
      }),
    ).toEqual([
      { tag: "a", attributes: { href: "myapp://item/1" }, children: ["a"] },
      { tag: "a", attributes: {}, children: ["b"] },
    ]);
    expect(
      rewriteMarkup("<div>{@html body}</div>", "A.svelte", {
        htmlSchemes: ["myapp"],
      })?.code,
    ).toContain('<SvelteNativeHtml html={body} schemes={["myapp"]} />');
  });

  it("fixes SVG attribute casing as the HTML parser does", () => {
    expect(
      rewriteMarkup(
        '<svg viewbox="0 0 10 10" preserveaspectratio={ratio}><text textlength="5" class="a">x</text><foreignObject><div viewbox="1"></div></foreignObject></svg><div viewbox="2"></div>',
        "A.svelte",
      )?.code,
    ).toBe(
      '<svg viewBox="0 0 10 10" preserveAspectRatio={ratio}><text textLength="5" class="a">x</text><foreignObject><div viewbox="1"></div></foreignObject></svg><div viewbox="2"></div>',
    );
    expect(
      rewriteMarkup(
        '<svelte:options namespace="svg" /><rect pathlength="3" />',
        "A.svelte",
      )?.code,
    ).toBe('<svelte:options namespace="svg" /><rect pathLength="3" />');
  });

  it("decodes {@html} entities in attribute values as browsers do", () => {
    expect(
      parseHtml(
        '<a href="?a=1&copy=2&amp;b=3&ampc" title="&copy 2026 &copyx">&copy 2026 &copyright &hellip &hellip;</a>',
      ),
    ).toEqual([
      {
        tag: "a",
        attributes: { href: "?a=1&copy=2&b=3&ampc", title: "© 2026 &copyx" },
        children: ["© 2026 ©right &hellip …"],
      },
    ]);
  });

  it("keeps the title of an {@html} SVG and drops the document title", () => {
    expect(
      parseHtml(
        '<title>Page</title><svg viewBox="0 0 8 8"><title>Logo</title><circle r="4"/></svg>',
      ),
    ).toEqual([
      {
        tag: "svg",
        attributes: { viewBox: "0 0 8 8" },
        children: [
          { tag: "title", attributes: {}, children: ["Logo"] },
          { tag: "circle", attributes: { r: "4" }, children: [] },
        ],
      },
    ]);
  });

  it("drops {@html} style properties that would position content over the screen", () => {
    expect(
      parseHtml(
        String.raw`<p style="color: red; position: fixed; Z-Index: 9; inset: 0; top: 0; inset-inline-start: 0; posit\69 on: fixed; posi/**/tion: absolute; font-weight: bold">x</p>`,
      ),
    ).toEqual([
      {
        tag: "p",
        attributes: { style: "color: red;font-weight: bold" },
        children: ["x"],
      },
    ]);
  });

  it("parses {@html} strings with many dropped tags in linear time", () => {
    const html = "<button>Buy</button>".repeat(50_000);
    const start = performance.now();
    expect(parseHtml(html)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("renders {@html} through the markup tags the host draws", async () => {
    await mount(HtmlString, {
      html: "<h2>Title</h2><p>Some <strong>bold</strong> text.</p><ul><li>One</li></ul>",
    });
    const shape = (node: unknown): unknown => {
      const element = node as {
        name: string;
        text: string;
        children: Array<unknown>;
      };
      return element.name === ""
        ? element.text
        : { [element.name]: element.children.map((child) => shape(child)) };
    };
    expect(byTestId("html")?.children.map((child) => shape(child))).toEqual([
      { h2: ["Title"] },
      { p: ["Some ", { strong: ["bold"] }, " text."] },
      { ul: [{ li: ["One"] }] },
    ]);
  });

  it("runs use: actions with the native element", async () => {
    await mount(Action);
    expect(text("action")).toBe("marked");
  });

  it("binds this to SVG and markup nodes, and clears it when they go away", async () => {
    await mount(BoundNodes);
    expect(text("bound")).toBe("svg p");
    const first = byTestId("chart")?.id;
    dispatch(byTestId("swap"), "click");
    flushSync();
    await settle();
    expect(byTestId("chart")?.id).not.toBe(first);
    expect(text("bound")).toBe("svg p");
    unmount?.();
    await mount(BoundNodes, { show: false });
    expect(text("bound")).toBe("none none");
  });

  it("maps <svelte:window> to the host's size, network, and key events", async () => {
    globalThis.__svelteEnvironment(
      JSON.stringify({
        viewportWidth: 390,
        viewportHeight: 844,
        pixelRatio: 3,
        onLine: true,
      }),
    );
    await mount(Window);
    expect(text("window")).toBe("390x844 3 true 0");
    globalThis.__svelteEnvironment(
      JSON.stringify({
        viewportWidth: 844,
        viewportHeight: 390,
        onLine: false,
      }),
    );
    flushSync();
    await settle();
    expect(text("window")).toBe("844x390 3 false 1");
    globalThis.__svelteKey(
      JSON.stringify({ type: "keydown", key: "ArrowLeft", code: "ArrowLeft" }),
    );
    globalThis.__svelteKey(
      JSON.stringify({ type: "keyup", key: "ArrowLeft", code: "ArrowLeft" }),
    );
    flushSync();
    await settle();
    expect(text("keys")).toBe("down ArrowLeft, up ArrowLeft");
    unmount?.();
    unmount = undefined;
    globalThis.__svelteKey(
      JSON.stringify({ type: "keydown", key: "a", code: "KeyA" }),
    );
    globalThis.__svelteEnvironment(
      JSON.stringify({ viewportWidth: 390, viewportHeight: 844, onLine: true }),
    );
  });

  it("renders nothing for <svelte:head>, with a note for the app's own files", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const head =
        "<svelte:head><title>Inbox</title>{@html tags}</svelte:head><p>Hi</p>";
      expect(rewriteMarkup(head, "src/Inbox.svelte")?.code).toBe("<p>Hi</p>");
      expect(
        rewriteMarkup(head, "node_modules/svelte-seo/Seo.svelte")?.code,
      ).toBe("<p>Hi</p>");
      expect(warn.mock.calls).toEqual([
        [
          "src/Inbox.svelte:1:1: <svelte:head> renders nothing in a native app. To set a screen's title, use <sn-screen title> or useScreen() from @sveltenative/core/kit.",
        ],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("renders <svelte:element> as the native element it names", async () => {
    await mount(Dynamic, { tag: "sn-label" });
    expect(byTestId("dynamic")?.name).toBe("sn-label");
  });

  it("renders {#await} while the promise is pending, resolved, and rejected", async () => {
    await mount(Awaiting);
    expect(text("await")).toBe("Loading");
    await tick();
    expect(text("await")).toBe("Loaded");
    unmount?.();
    await mount(Awaiting, { fails: true });
    await tick();
    expect(text("await")).toBe("Offline");
  });

  it("shows a boundary's failed snippet when a child throws", async () => {
    await mount(Boundary);
    expect(text("failed")).toBe("Broken");
  });

  it("runs $inspect and $effect.pre", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await mount(Runes);
      expect(text("pre")).toBe("pre 0");
      dispatch(byTestId("add"), "click");
      flushSync();
      await settle();
      expect(text("pre")).toBe("pre 0,1");
      expect(log.mock.calls.slice(0, 2)).toEqual([[0], [1]]);
    } finally {
      log.mockRestore();
    }
  });

  it("ignores a <style> block without warning about its scope class", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await mount(Styled);
      expect(byTestId("styled")).toBeDefined();
      expect(warn.mock.calls.flat().join("\n")).not.toContain("svelte-");
    } finally {
      warn.mockRestore();
    }
  });
});
