import { flushSync } from "svelte";
import { compile } from "svelte/compiler";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  rewriteMarkup,
  svelteNativePreprocess,
} from "@sveltenative/core/preprocess";
import {
  byTestId,
  dispatch,
  edit,
  find,
  mountComponent,
  reset,
  settle,
} from "./bridge.ts";
import Bindings from "./components/Bindings.svelte";

let unmount: (() => void) | undefined;

async function update(change: () => void): Promise<void> {
  change();
  flushSync();
  await settle();
}

function state(): Record<string, unknown> {
  const text = byTestId("state")?.children[0]?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

beforeEach(async () => {
  reset();
  unmount = mountComponent(Bindings);
  flushSync();
  await settle();
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
});

function scrollingEach(list: string, classes = "overflow-y-auto"): string {
  const row = "<p>{item}</p>";
  return `<div class="${classes}">{#each ${list} as item}${row}{/each}</div>`;
}

describe("bind: on elements", () => {
  it("bind values that the native controls change", async () => {
    await update(() => edit(byTestId("name"), "input", "value", "Ada"));
    await update(() => edit(byTestId("on"), "change", "checked", true));
    await update(() => edit(byTestId("flavor"), "change", "value", "mint"));
    await update(() => edit(byTestId("volume"), "input", "value", 0.8));
    await update(() => edit(byTestId("count"), "input", "value", 2));
    await update(() => edit(byTestId("date"), "input", "value", "1970-01-02"));
    await update(() =>
      edit(byTestId("tabs"), "selectionchange", "selection", "settings"),
    );
    await update(() => edit(byTestId("more"), "toggle", "open", true));
    await update(() => edit(byTestId("password"), "input", "value", "hunter2"));
    await update(() => edit(byTestId("notes"), "input", "value", "Line\nTwo"));
    await update(() => edit(byTestId("price"), "input", "value", 12.25));
    await update(() =>
      edit(byTestId("toppings"), "change", "value", ["cheese", "olives"]),
    );
    await update(() =>
      edit(byTestId("days"), "change", "value", ["2026-11-25", "2026-12-01"]),
    );
    await update(() => edit(byTestId("color"), "input", "value", "#00FF0080"));
    await update(() =>
      edit(byTestId("split"), "visibilitychange", "visibility", "detailOnly"),
    );
    await update(() =>
      edit(byTestId("split"), "compactcolumnchange", "compactcolumn", "detail"),
    );
    const search = find("sn-search");
    await update(() => edit(search, "input", "value", "app"));
    await update(() => edit(search, "presentedchange", "presented", true));
    await update(() => edit(search, "tokenschange", "tokens", []));
    await update(() => edit(search, "scopechange", "scope", "recent"));
    await update(() => dispatch(search, "submit"));
    expect(state()).toMatchObject({
      query: "app",
      isSearching: true,
      tokens: [],
      scope: "recent",
      searches: 1,
    });
    expect(search?.attributes.get("tokens")).toEqual([]);
    expect(state()).toMatchObject({
      name: "Ada",
      isOn: true,
      flavor: "mint",
      volume: 0.8,
      count: 2,
      date: 86_400_000,
      tab: "settings",
      changes: 1,
      isExpanded: true,
      password: "hunter2",
      notes: "Line\nTwo",
      price: 12.25,
      toppings: ["cheese", "olives"],
      days: ["2026-11-25", "2026-12-01"],
      color: "#00FF0080",
      visibility: "detailOnly",
      column: "detail",
    });
    await update(() => edit(byTestId("price"), "input", "value", null));
    expect(state().price).toBeNull();
  });

  it("bind an attribute of a native component to its change event", async () => {
    const chart = byTestId("chart");
    expect(chart?.attributes.get("listens")).toEqual(["xselectionchange"]);
    await update(() => edit(chart, "xselectionchange", "xselection", "Feb"));
    expect(state().picked).toBe("Feb");
    expect(chart?.attributes.get("xselection")).toBe("Feb");
    await update(() => edit(chart, "xselectionchange", "xselection", null));
    expect(state().picked).toBeNull();
  });

  it("send the bound value to the native control", () => {
    expect(byTestId("name")?.attributes.get("value")).toBe("");
    expect(byTestId("flavor")?.attributes.get("value")).toBe("vanilla");
    expect(byTestId("volume")?.attributes.get("value")).toBe(0.5);
    expect(byTestId("tabs")?.attributes.get("selection")).toBe("home");
    expect(byTestId("price")?.attributes.get("value")).toBe(4.5);
    expect(byTestId("toppings")?.attributes.get("value")).toEqual(["cheese"]);
    expect(byTestId("toppings")?.attributes.get("multiple")).toBe("");
    expect(byTestId("days")?.attributes.get("value")).toEqual([]);
    expect(byTestId("color")?.attributes.get("value")).toBe("#FF0000");
    expect(byTestId("split")?.attributes.get("visibility")).toBe("all");
    expect(byTestId("split")?.attributes.get("compactcolumn")).toBe("sidebar");
    const search = find("sn-search");
    expect(search?.attributes.get("tokens")).toEqual([
      { id: 1, label: "Fruit" },
    ]);
    expect(search?.attributes.get("scope")).toBe("all");
    expect(search?.attributes.get("scopes")).toEqual([
      "all",
      { value: "recent", title: "Recent" },
    ]);
    expect(find("p", search)?.attributes.get("completion")).toBe("Apple");
    expect(byTestId("password")?.attributes.get("type")).toBe("password");
  });

  it("let a function binding change the value the control shows", async () => {
    await update(() => edit(byTestId("short"), "input", "value", "abcdef"));
    expect(state().short).toBe("abc");
    expect(byTestId("short")?.attributes.get("value")).toBe("abc");
  });

  it("pass other handlers through", async () => {
    await update(() => dispatch(byTestId("name"), "submit"));
    expect(state().submitted).toBe(1);
  });

  it("update the bound value before the element's own handlers run", async () => {
    await update(() => edit(byTestId("name"), "input", "value", "Grace"));
    expect(state().echoed).toBe("Grace");
  });

  it("bind focus both ways", async () => {
    const field = byTestId("name");
    expect(field?.attributes.get("focused")).toBe(false);
    await update(() => dispatch(field, "focus"));
    expect(state().isNameFocused).toBe(true);
    expect(field?.attributes.get("focused")).toBe(true);
    await update(() => dispatch(byTestId("blur"), "click"));
    expect(state().isNameFocused).toBe(false);
    expect(field?.attributes.get("focused")).toBe(false);
    await update(() => dispatch(field, "focus"));
    await update(() => dispatch(field, "blur"));
    expect(state().isNameFocused).toBe(false);
  });

  it("bind a text selection both ways", async () => {
    const notes = byTestId("notes");
    expect(notes?.attributes.get("selection")).toEqual({ start: 0, end: 0 });
    await update(() =>
      dispatch(notes, "selectionchange", { start: 3, end: 5 }),
    );
    expect(state().notesSelection).toEqual({ start: 3, end: 5 });
    await update(() => dispatch(byTestId("select-notes"), "click"));
    expect(notes?.attributes.get("selection")).toEqual({ start: 0, end: 2 });
  });

  it("sync VoiceOver focus both ways", async () => {
    const total = byTestId("total");
    expect(total?.attributes.get("accessibilityfocused")).toBe(false);
    expect(total?.attributes.get("listens")).toContain(
      "accessibilityfocusedchange",
    );
    await update(() => dispatch(byTestId("read-total"), "click"));
    expect(total?.attributes.get("accessibilityfocused")).toBe(true);
    await update(() => dispatch(total, "accessibilityfocusedchange", false));
    expect(state().isTotalFocused).toBe(false);
    expect(total?.attributes.get("accessibilityfocused")).toBe(false);
    await update(() => dispatch(total, "accessibilityfocusedchange", true));
    expect(state().isTotalFocused).toBe(true);
  });

  it("turns a scene accessory on and off and reports when it can show", async () => {
    const accessory = find("ios:scene-accessory");
    expect(accessory?.attributes.get("variant")).toBe("external");
    expect(accessory?.attributes.get("enabled")).toBe(true);
    await update(() => dispatch(accessory, "availabilitychange", true));
    expect(state()).toMatchObject({ isAccessoryAvailable: true });
    await update(() => dispatch(accessory, "enabledchange", false));
    expect(state()).toMatchObject({ isAccessoryEnabled: false });
    expect(accessory?.attributes.get("enabled")).toBe(false);
  });

  it("closes a swiped-away dialog whatever oncancel does, and keeps one with confirmdismiss open", async () => {
    await update(() => dispatch(byTestId("open"), "click"));
    await update(() => dispatch(byTestId("sheet"), "cancel"));
    await update(() => dispatch(byTestId("guarded"), "cancel"));
    expect(byTestId("sheet")?.attributes.get("open")).toBe(false);
    expect(byTestId("guarded")?.attributes.get("open")).toBe(true);
    expect(state()).toMatchObject({
      isSheetPresented: false,
      isGuardedPresented: true,
    });
  });

  it("present and dismiss every presentation through bound flags", async () => {
    const dialogs = ["sheet", "alert", "cover", "popover", "actions"];
    for (const id of dialogs)
      expect(byTestId(id)?.attributes.get("open")).toBe(false);
    expect(find("sn-inspector")).toBeUndefined();
    await update(() => dispatch(byTestId("open"), "click"));
    for (const id of dialogs)
      expect(byTestId(id)?.attributes.get("open")).toBe(true);
    expect(byTestId("popover")?.attributes.get("detents")).toEqual([
      { fraction: 0.3 },
      { points: 200 },
    ]);
    expect(find("sn-inspector")?.attributes.get("columnwidth")).toEqual({
      ideal: 300,
    });
    for (const id of ["sheet", "cover", "popover"])
      await update(() => dispatch(byTestId(id), "cancel"));
    for (const id of ["alert", "actions"])
      await update(() => dispatch(byTestId(id), "close"));
    await update(() =>
      dispatch(find("sn-inspector"), "presentedchange", false),
    );
    for (const id of dialogs)
      expect(byTestId(id)?.attributes.get("open")).toBe(false);
    expect(find("sn-inspector")).toBeUndefined();
    expect(state()).toMatchObject({
      isSheetPresented: false,
      isAlertPresented: false,
      isCoverPresented: false,
      isPopoverPresented: false,
      isInspectorPresented: false,
      isDialogPresented: false,
    });
  });
});

function compiles(source: string): void {
  compile(source, {
    filename: "A.svelte",
    experimental: { customRenderer: "@sveltenative/core/renderer" },
  });
}

describe("the platform attribute preprocess", () => {
  it("keeps ios: attributes static and silences Svelte's colon warning", () => {
    const code =
      rewriteMarkup(
        '<p ios:rotor="Warnings" ios:traits={traits} ios:linked-group="row {index}" ios:accessibility-focused class="ios:text-blue-600">Low</p>',
        "A.svelte",
      )?.code ?? "";
    expect(code).toBe(
      '<!-- svelte-ignore attribute_illegal_colon --><p ios:rotor="Warnings" ios:traits={traits} ios:linked-group="row {index}" ios:accessibility-focused={true} class="ios:text-blue-600">Low</p>',
    );
    const compiled = compile(
      `<script>let traits = $state("header"); let index = $state(1);</script>${code}`,
      {
        filename: "A.svelte",
        experimental: { customRenderer: "@sveltenative/core/renderer" },
      },
    );
    expect(compiled.warnings).toEqual([]);
    expect(compiled.js.code).toContain("'ios:rotor': 'Warnings'");
    expect(compiled.js.code).not.toContain("attribute_effect");
    expect(
      rewriteMarkup('<p class="ios:text-blue-600">Low</p>', "A.svelte"),
    ).toBeNull();
  });
});

describe("the bind: preprocess", () => {
  it("rewrites bindings into a value and an attachment", () => {
    const rewritten = rewriteMarkup(
      '<script lang="ts">\n  let name = $state("");\n</script>\n\n<input bind:value={name} />\n',
      "A.svelte",
    );
    expect(rewritten?.code).toBe(
      '<script lang="ts">import { bind as __sveltenativeBind } from "@sveltenative/core/renderer";\n  let name = $state("");\n</script>\n\n<input value={name} {@attach __sveltenativeBind("value", (__sveltenativeValue) => {name = __sveltenativeValue;})} />\n',
    );
  });

  it("binds focus on any element", () => {
    expect(
      rewriteMarkup("<div focusable bind:focused={active}></div>", "A.svelte")
        ?.code,
    ).toContain(
      '<div focusable focused={active} {@attach __sveltenativeBind("focused", (__sveltenativeValue) => {active = __sveltenativeValue;})}></div>',
    );
  });

  it("adds a script, supports getter and setter pairs, and gates presentations", () => {
    const code =
      rewriteMarkup(
        "<input bind:value={() => text, (next) => (text = next.trim())} />\n<sn-inspector bind:presented={open}><p>Hi</p></sn-inspector>",
        "A.svelte",
      )?.code ?? "";
    expect(code).toContain(
      '<script>import { bind as __sveltenativeBind } from "@sveltenative/core/renderer";</script>',
    );
    expect(code).toContain(
      '<input value={(() => text)()} {@attach __sveltenativeBind("value", ((next) => (text = next.trim())))} />',
    );
    expect(code).toContain(
      '{#if open}<sn-inspector {@attach __sveltenativeBind("presented", (__sveltenativeValue) => {open = __sveltenativeValue;})}><p>Hi</p></sn-inspector>{/if}',
    );
    expect(() => {
      compiles(code);
    }).not.toThrow();
  });

  it("binds any attribute of a native component to the event named after it", () => {
    expect(
      rewriteMarkup("<chart bind:xselection={picked}></chart>", "A.svelte")
        ?.code,
    ).toContain(
      '<chart xselection={picked} {@attach __sveltenativeBind("xselection", (__sveltenativeValue) => {picked = __sveltenativeValue;})}></chart>',
    );
    expect(() =>
      rewriteMarkup("<p bind:value={text}></p>", "A.svelte"),
    ).toThrow(
      "<p> has no bindable attributes, so bind:value doesn't work on it.",
    );
  });

  it("returns a source map for files it leaves alone", async () => {
    const result = await svelteNativePreprocess().markup?.({
      content: "<div></div>",
      filename: "A.svelte",
    });
    expect(result).toMatchObject({
      code: "<div></div>",
      map: { sources: ["A.svelte"] },
    });
  });

  it("makes a scrolling div lazy when its children come from a long or unbounded each", () => {
    const isLazy = (markup: string, script = ""): boolean =>
      (
        rewriteMarkup(`<script>${script}</script>${markup}`, "A.svelte")
          ?.code ?? ""
      ).includes(" lazy");
    expect(isLazy(scrollingEach("items"))).toBe(true);
    expect(isLazy(scrollingEach("data.rows"))).toBe(true);
    expect(isLazy(scrollingEach("{ length: 21 }"))).toBe(true);
    expect(isLazy(scrollingEach("{ length: 20 }"))).toBe(false);
    expect(isLazy(scrollingEach("[1, 2, 3]"))).toBe(false);
    expect(
      isLazy(scrollingEach("Array.from({ length: 100 }, (_, i) => i)")),
    ).toBe(true);
    expect(isLazy(scrollingEach("short"), "const short = ['a', 'b'];")).toBe(
      false,
    );
    expect(
      isLazy(
        scrollingEach("rows"),
        "const rows = Array.from({ length: 10_000 });",
      ),
    ).toBe(true);
    expect(isLazy(scrollingEach("items", "overflow-x-auto"))).toBe(true);
    expect(isLazy(scrollingEach("items", "flex"))).toBe(false);
    expect(isLazy(scrollingEach("items", "overflow-auto"))).toBe(false);
    expect(isLazy(scrollingEach("items", "grid overflow-y-auto"))).toBe(true);
    expect(
      isLazy(scrollingEach("items", "flex flex-wrap overflow-y-auto")),
    ).toBe(false);
    expect(isLazy(scrollingEach("items", "md:overflow-y-auto"))).toBe(false);
    expect(
      isLazy(
        '<section style="overflow-y: scroll">{#each items as item}<p>{item}</p>{/each}</section>',
      ),
    ).toBe(true);
    expect(
      isLazy(
        '<div class="overflow-y-auto">{#if open}{#each items as item}<p>{item}</p>{/each}{/if}</div>',
      ),
    ).toBe(false);
    expect(
      rewriteMarkup(
        '<div class="overflow-y-auto" lazy={false}>{#each items as item}<p>{item}</p>{/each}</div>',
        "A.svelte",
      ),
    ).toBeNull();
    expect(rewriteMarkup(scrollingEach("items"), "A.svelte")?.code).toBe(
      '<div lazy class="overflow-y-auto">{#each items as item}<p>{item}</p>{/each}</div>',
    );
  });

  it("leaves components and files without element bindings alone", () => {
    expect(rewriteMarkup("<Field bind:value={name} />", "A.svelte")).toBeNull();
    expect(rewriteMarkup("<p>bind:value</p>", "A.svelte")).toBeNull();
  });

  it("rejects bindings that the element doesn't support", () => {
    expect(() =>
      rewriteMarkup('<input type="checkbox" bind:value={on} />', "A.svelte"),
    ).toThrow(
      "A.svelte:1:24: <input> supports bind:focused, bind:focus, or bind:checked, not bind:value.",
    );
    expect(() =>
      rewriteMarkup("<input bind:checked={on} />", "A.svelte"),
    ).toThrow(
      "A.svelte:1:8: <input> supports bind:focused, bind:focus, bind:value, or bind:selection, not bind:checked.",
    );
    expect(() =>
      rewriteMarkup("<div bind:spacing={gap}></div>", "A.svelte"),
    ).toThrow(
      "<div> supports bind:scrollid, bind:focused, or bind:focus, not bind:spacing.",
    );
    expect(() =>
      rewriteMarkup("<input bind:value={name + 1} />", "A.svelte"),
    ).toThrow(
      "bind:value takes a variable, a property, or a getter and a setter",
    );
  });
});
