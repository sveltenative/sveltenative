import type { ChildProcess } from "node:child_process";
import type { Component } from "svelte";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import { resolveConfig } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ImageTable } from "../src/dom/image-table.ts";
import type { Platform } from "../src/platform.ts";
import { attachments, isSplitColumn } from "../src/dom/columns.ts";
import { webCSS } from "../src/dom/css-functions.ts";
import { readImages } from "../src/dom/image-table.ts";
import images from "../src/dom/images.ts";
import modifierHelpers, { cssOf } from "../src/dom/modifiers.ts";
import { numberOptions, NumberText } from "../src/dom/number-text.ts";
import { svelteNativeWebPreprocess } from "../src/dom/preprocess.ts";
import { svelteNativeWeb } from "../src/dom/vite.ts";
import { lucide } from "../src/icons/sets.ts";
import { svelteNative } from "../src/vite.ts";

vi.mock(import("@sveltejs/kit/vite"), async (original) => {
  const actual = await original();
  return { ...actual, sveltekit: vi.fn(actual.sveltekit) };
});

vi.mock("virtual:sveltenative/dom-images", () => ({
  default: new Map([
    [
      "asset:Logo",
      [
        ["/assets/logo@2x.png", 2],
        ["/assets/logo@3x.png", 3],
      ],
    ],
    ["photos/mono.png", [["/assets/mono.png", 1]]],
  ]),
}));

const preprocessor = svelteNativeWebPreprocess();

async function transform(content: string): Promise<string | undefined> {
  const processed = await preprocessor.markup?.({
    content,
    filename: "Test.svelte",
  });
  return processed?.code;
}

async function renderOf(
  code: string | undefined,
  props: Record<string, unknown> = {},
): Promise<string> {
  const folder = path.join(import.meta.dirname, "../build");
  mkdirSync(folder, { recursive: true });
  const file = path.join(
    mkdtempSync(path.join(folder, "render-")),
    "component.js",
  );
  writeFileSync(
    file,
    compile(code ?? "", { generate: "server", filename: "Test.svelte" }).js
      .code,
  );
  try {
    const module = (await import(file)) as { default: Component };
    return render(module.default, { props }).body.replaceAll(
      /<!--[^>]*-->/g,
      "",
    );
  } finally {
    rmSync(path.dirname(file), { recursive: true, force: true });
  }
}

describe("the web preprocess", () => {
  it("leaves HTML elements alone", async () => {
    expect(
      await transform('<div><input type="text" /><a href="/one">One</a></div>'),
    ).toBeUndefined();
  });

  it("turns native elements into imported components that compile", async () => {
    const code = await transform(
      '<script lang="ts">\n  const title = "Inbox";\n</script>\n<sn-screen {title}><div class="flex flex-col gap-2"><div><sn-label>Inbox</sn-label></div></div></sn-screen>',
    );
    expect(code).toContain("import SvelteNative_SnScreen from");
    expect(code).toContain("<SvelteNative_SnScreen {title}>");
    expect(code).toContain('<div class="flex flex-col gap-2">');
    expect(code).toContain(
      "<SvelteNative_SnLabel>Inbox</SvelteNative_SnLabel>",
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("adds a script when the component has none", async () => {
    const code = await transform("<sn-label>One</sn-label>");
    expect(code).toMatch(/^<script>\nimport SvelteNative_SnLabel from /);
    expect(() => compile(code ?? "", { generate: "server" })).not.toThrow();
  });

  it("hoists a label's icon into a snippet", async () => {
    const code = await transform(
      '<sn-label title="Unread"><sn-icon><span>●</span></sn-icon></sn-label>',
    );
    expect(code).toContain(
      '<SvelteNative_SnLabel title="Unread">{#snippet icon()}<span>●</span>{/snippet}</SvelteNative_SnLabel>',
    );
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("hoists a label's named icon into a snippet as it is", async () => {
    const code = await transform(
      '<sn-label title="Inbox"><sn-icon name="lucide:inbox" /></sn-label>',
    );
    expect(code).toContain("{#snippet icon()}");
    expect(code).toContain('name="lucide:inbox"');
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("wraps each row of a list or section in a list item", async () => {
    const code = await transform(
      '<script>let items = [];</script><sn-list><sn-section footer="Two"><header><b>Mail</b></header>{#each items as item (item)}<a href="/{item}">{item}</a>{/each}</sn-section><sn-search></sn-search>{#if items.length === 0}<sn-empty />{/if}</sn-list>',
    );
    expect(code).toContain(
      '<SvelteNative_SnSection footer="Two">{#snippet header()}<b>Mail</b>{/snippet}{#each items as item (item)}<SvelteNative_SnRow><a href="/{item}">{item}</a></SvelteNative_SnRow>{/each}</SvelteNative_SnSection>',
    );
    expect(code).toContain(
      "<SvelteNative_SnList><SvelteNative_SnRow><SvelteNative_SnSection",
    );
    expect(code).toContain(
      "</SvelteNative_SnSection></SvelteNative_SnRow><SvelteNative_SnSearch></SvelteNative_SnSearch>{#if items.length === 0}<SvelteNative_SnRow><SvelteNative_SnEmpty /></SvelteNative_SnRow>{/if}",
    );
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("imports the row component only where it wraps rows", async () => {
    const code = await transform("<sn-list><p>One</p></sn-list>");
    expect(code).toMatch(/import SvelteNative_SnRow from ".*\/SnRow\.svelte";/);
    const empty = await transform("<sn-list></sn-list>");
    expect(empty).not.toContain("SvelteNative_SnRow");
  });

  it("applies a list's initial editing at the start of its edit scope", async () => {
    const code = await transform(
      "<script>let editing = $state(true);</script><sn-toolbar><sn-edit-button /></sn-toolbar><div><sn-list editing={false}><p>One</p></sn-list><sn-list bind:editing><p>Two</p></sn-list></div><sn-screen><sn-edit-button /><div><sn-list editing><p>Three</p></sn-list></div></sn-screen>",
    );
    expect(code).toContain(
      "<SvelteNative_InitialEditing editing={(editing)} /><SvelteNative_SnToolbar>",
    );
    expect(code).toContain(
      "<SvelteNative_SnScreen><SvelteNative_InitialEditing editing={true} /><SvelteNative_SnEditButton />",
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    for (const source of [
      "<sn-edit-button />{#if shown}<sn-list editing><p>One</p></sn-list>{/if}",
      "<sn-edit-button /><sn-list editing><p>One</p></sn-list>{#each lists as list (list)}<sn-list editing={list}><p>Two</p></sn-list>{/each}",
      "<sn-edit-button /><Card><sn-list editing><p>One</p></sn-list></Card>",
      "<sn-edit-button /><sn-list editing {...rest}><p>One</p></sn-list>",
      "{const on = true}<sn-edit-button /><sn-list editing={on}><p>One</p></sn-list>",
    ])
      expect(await transform(source)).not.toContain(
        "SvelteNative_InitialEditing",
      );
    const nested = await transform(
      "<sn-edit-button /><sn-screen><sn-list editing><p>One</p></sn-list></sn-screen><sn-list><p>Two</p></sn-list>",
    );
    expect(nested).toContain(
      "<SvelteNative_SnScreen><SvelteNative_InitialEditing editing={true} /><SvelteNative_SnList",
    );
    expect(nested?.match(/<SvelteNative_InitialEditing /g)).toHaveLength(1);
  });

  it("hoists section actions and a control group's label into snippets", async () => {
    const code = await transform(
      '<sn-list><sn-section header="Fruit"><p>Fig</p><sn-section-actions><button>Add</button></sn-section-actions></sn-section></sn-list><sn-control-group title="Zoom"><label>Size</label><button>In</button></sn-control-group>',
    );
    expect(code).toContain(
      '<SvelteNative_SnSection header="Fruit">{#snippet actions()}<SvelteNative_SnSectionActions><button>Add</button></SvelteNative_SnSectionActions>{/snippet}<SvelteNative_SnRow><p>Fig</p></SvelteNative_SnRow></SvelteNative_SnSection>',
    );
    expect(code).toContain(
      '<SvelteNative_SnControlGroup title="Zoom">{#snippet label()}Size{/snippet}<button>In</button></SvelteNative_SnControlGroup>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("keeps swipe actions out of the rows and warns on bind:this", async () => {
    const code = await transform(
      '<script>let actions;</script><sn-list><div><p>Row</p><sn-swipe-actions edge="leading" bind:this={actions}><button>Flag</button></sn-swipe-actions></div><sn-swipe-actions><button>Loose</button></sn-swipe-actions></sn-list>',
    );
    expect(code).toContain(
      '<SvelteNative_SnRow><div><p>Row</p><SvelteNative_SnSwipeActions edge="leading" {@attach SvelteNative_bindThis({ get: () => actions, set: (SvelteNative_element) => (actions = SvelteNative_element) })}><button>Flag</button></SvelteNative_SnSwipeActions></div></SvelteNative_SnRow><SvelteNative_SnSwipeActions><button>Loose</button></SvelteNative_SnSwipeActions>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("puts a table's columns in its header and each row's children in cells", async () => {
    const code = await transform(
      '<script>let columns = ["Kind"]; let rows = [];</script><sn-table><sn-table-column id="name" title="Name" width={{ min: 160 }} />{#each columns as column (column)}<sn-table-column title={column} width={80} />{/each}{#each rows as row (row)}<sn-table-row tag={row}><span>{row}</span>{#if row}<b>Yes</b>{/if}</sn-table-row>{/each}</sn-table>',
    );
    expect(code).toContain(
      '<SvelteNative_SnTable>{#snippet columns()}<SvelteNative_SnTableColumn id="name" title="Name" width={{ min: 160 }} />{#each columns as column (column)}<SvelteNative_SnTableColumn title={column} width={80} />{/each}{/snippet}',
    );
    expect(code).toContain(
      '<SvelteNative_SnTableRow tag={row}><td class="sn-cell"><span>{row}</span></td>{#if row}<td class="sn-cell"><b>Yes</b></td>{/if}</SvelteNative_SnTableRow>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("lets a slot child win over the attribute of the same name", async () => {
    const code = await transform(
      '<sn-section header="Plain" footer="Kept"><header><b>Rich</b></header><p>Fig</p></sn-section><sn-label icon="star" title="Star"><sn-icon><span>★</span></sn-icon></sn-label>',
    );
    expect(code).toContain(
      '<SvelteNative_SnSection  footer="Kept">{#snippet header()}<b>Rich</b>{/snippet}',
    );
    expect(code).toContain(
      '<SvelteNative_SnLabel  title="Star">{#snippet icon()}<span>★</span>{/snippet}</SvelteNative_SnLabel>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("hoists a menu's label into a snippet", async () => {
    const code = await transform(
      "<sn-menu><label><b>Sort</b></label><button>Newest</button></sn-menu>",
    );
    expect(code).toContain(
      "<SvelteNative_SnMenu>{#snippet label()}<b>Sort</b>{/snippet}<button>Newest</button></SvelteNative_SnMenu>",
    );
  });

  it("keeps a menu's label that labels a control among its items", async () => {
    const code = await transform(
      '<sn-menu title="Options"><label>Sort by <select><option>Name</option></select></label></sn-menu>',
    );
    expect(code).toContain(
      '<SvelteNative_SnMenu title="Options"><label>Sort by <select><option>Name</option></select></label></SvelteNative_SnMenu>',
    );
  });

  it("keeps the ARIA roles of buttons that iOS reads as traits", async () => {
    const code = await transform(
      '<script lang="ts">\n  let on = $state(false);\n</script>\n<button role="switch" aria-checked={on}>Wi-Fi</button><button role="tab" aria-selected={on}>One</button><button role="close">Close</button>',
    );
    expect(code).toContain(
      '<button role="switch" aria-checked={on}>Wi-Fi</button><button role="tab" aria-selected={on}>One</button><button data-role="close">Close</button>',
    );
    expect(modifierHelpers.ariaRole("link")).toBe("link");
    expect(modifierHelpers.ariaRole("cancel")).toBeUndefined();
    expect(modifierHelpers.ariaRole(undefined)).toBeUndefined();
  });

  it("gives plain HTML the roles, names, and focus that iOS gives the same markup", async () => {
    const code = await transform(
      '<script lang="ts">\n  let kind = $state("cancel");\n</script>\n<div aria-label="Totals"><p>One</p></div><button role="destructive">Delete</button><button role={kind} aria-selected={true}>Keep</button><iframe src="https://example.com"></iframe><input type="file" /><div class="md:overflow-x-auto"><p>Wide</p></div><div role="slider" aria-label="Rating" aria-valuenow={3}><button>1</button></div>',
    );
    expect(code).toContain('<div role="group" aria-label="Totals">');
    expect(code).toContain('<button data-role="destructive">Delete</button>');
    expect(code).toContain(
      "<button role={SvelteNative_modifiers.ariaRole((kind))} data-role={(kind)} aria-pressed={(true)}>Keep</button>",
    );
    expect(code).toContain(
      '<iframe {@attach SvelteNative_controls.frame} src="https://example.com">',
    );
    expect(code).toContain(
      '<input {@attach SvelteNative_controls.file} type="file" />',
    );
    expect(code).toContain(
      '<div {@attach SvelteNative_behaviors.scroller} class="md:overflow-x-auto">',
    );
    expect(code).toContain(
      '<div {@attach SvelteNative_behaviors.slider} role="slider"',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("renames a native element that closes right before its parent's closing tag", async () => {
    const code = await transform(
      '<sn-menu title="Mail"><sn-menu title="Move To"><button>Archive</button></sn-menu></sn-menu><sn-tabs><sn-tab title="Inbox"><p>One</p></sn-tab></sn-tabs>',
    );
    expect(code).toContain(
      "<button>Archive</button></SvelteNative_SnMenu></SvelteNative_SnMenu>",
    );
    expect(code).toContain(
      "<p>One</p></SvelteNative_SnTab></SvelteNative_SnTabs>",
    );
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("turns a context menu into its web version", async () => {
    const code = await transform(
      '<div><p>Row</p><sn-context-menu><button>Open</button><div slot="preview"><p>Big</p></div></sn-context-menu></div>',
    );
    expect(code).toContain("<SvelteNative_SnContextMenu><button>Open</button>");
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("leaves the accessibility actions out of the page", async () => {
    const code = await transform(
      "<div><p>Row</p><sn-actions><button>Archive</button></sn-actions></div>",
    );
    expect(code).toContain(
      "<SvelteNative_SnActions><button>Archive</button></SvelteNative_SnActions>",
    );
    expect(() => compile(code ?? "", { generate: "client" })).not.toThrow();
  });

  it("counts a split view's columns when the markup fixes them", async () => {
    const code = await transform(
      '<script>let page = "a";</script><sn-split bind:visibility={page}>\n  <sn-screen title="Side" />\n  <!-- detail -->\n  {#if page === "a"}<sn-screen title="A" />{:else}<sn-screen title="B" />{/if}\n</sn-split><sn-split>{#each [1, 2] as n (n)}<sn-screen title="{n}" />{/each}</sn-split>',
    );
    expect(code).toContain(
      "<SvelteNative_SnSplit columns={2} bind:visibility={page}>",
    );
    expect(code).toContain("<SvelteNative_SnSplit>{#each");
    expect(() => compile(code ?? "", { generate: "server" })).not.toThrow();
  });

  it("places each split column by the element children before it", async () => {
    const code = await transform(
      '<script>let wide = true;</script><sn-split>\n  <div />\n  {#if wide}<sn-screen title="Middle" />{/if}\n  <sn-stack><sn-screen title="Root" /></sn-stack>\n</sn-split>',
    );
    expect(code).toContain(
      "<SvelteNative_SnSplit columns={1 + (wide ? 1 : 0) + 1}>",
    );
    expect(code).toContain('<SvelteNative_SnScreen column={1} title="Middle"');
    expect(code).toContain(
      "<SvelteNative_SnStack column={1 + (wide ? 1 : 0)}>",
    );
    expect(code).toContain('<SvelteNative_SnScreen title="Root"');
    expect(() => compile(code ?? "", { generate: "server" })).not.toThrow();
  });

  it("moves a split's presentations, attachments, and positioned or removed children out of its columns", async () => {
    const code = await transform(
      '<script>let open = $state(false); let wide = true;</script><sn-split>\n  <sn-screen title="Mailboxes" />\n  <sn-search />\n  {#if wide}<sn-toolbar />{/if}\n  <div class="absolute">Badge</div>\n  <div style="position: fixed">Banner</div>\n  <div removed />\n  <div slot="extra" />\n  <sn-screen title="Message" />\n  <dialog bind:open><p>Compose</p></dialog>\n</sn-split>',
    );
    expect(code).toContain("<SvelteNative_SnSplit columns={2}>");
    expect(code).toContain('<SvelteNative_SnScreen column={1} title="Message"');
    const attached = /\{#snippet attachments\(\)\}([\s\S]*?)\{\/snippet\}/.exec(
      code ?? "",
    )?.[1];
    for (const part of [
      "<SvelteNative_SnSearch",
      "{#if wide}<SvelteNative_SnToolbar",
      "Badge",
      "Banner",
      '<div style="display: none" />',
      'slot="extra"',
      "<SvelteNative_SnDialog",
    ])
      expect(attached).toContain(part);
    expect(attached).not.toContain("SnScreen");
    expect(() => compile(code ?? "", { generate: "server" })).not.toThrow();
  });

  it("keeps the style of a time as its date style apart from its modifiers", async () => {
    const code = await transform(
      '<script lang="ts">\n  const style = "timer";\n  let hue = $state("red");\n</script>\n<time style="relative" color="red" />\n<time {style} color={hue} />\n<time style={"date"} testid="when" />',
    );
    expect(code).toContain(
      '<SvelteNative_SnTime format="relative" style="color: light-dark(#ff3b30, #ff453a)" />',
    );
    expect(code).toContain(
      '<SvelteNative_SnTime format={style} style={SvelteNative_modifiers.style(undefined, { "color": (hue) })} />',
    );
    expect(code).toContain(
      '<SvelteNative_SnTime format={"date"} testid="when" />',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("turns a dialog and an inspector into their web versions", async () => {
    const code = await transform(
      '<script lang="ts">\n  let open = $state(false);\n  let dialog: HTMLDialogElement | undefined = $state();\n</script>\n<dialog bind:open bind:this={dialog} presentation="popover" padding={8}><p>One</p></dialog><sn-inspector columnwidth={300}><p>Two</p></sn-inspector>',
    );
    expect(code).toContain("import SvelteNative_SnDialog from");
    expect(code).toContain("import SvelteNative_SnInspector from");
    expect(code).toMatch(
      /<SvelteNative_SnDialog bind:open \{@attach SvelteNative_bindThis\(.*\)\} presentation="popover" style="padding-top: 8px; /,
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("passes native elements without a web version through", async () => {
    const code = await transform("<sn-gauge value={1}><p>One</p></sn-gauge>");
    expect(code).toContain(
      '<SvelteNative_Passthrough name={"sn-gauge"} ><p>One</p>',
    );
  });

  it("binds bind:this on native elements to their root element", async () => {
    const code = await transform(
      '<script lang="ts">\n  let query = $state("");\n  let search: HTMLElement | undefined = $state();\n  let list: HTMLElement | undefined = $state();\n  let tip: HTMLElement | undefined = $state();\n  let box: HTMLElement | undefined = $state();\n  const rows: Array<HTMLElement | undefined> = $state([]);\n  const groups = [{ id: 1, rows: [{ name: "a" }] }];\n  const table: Array<{ links: Record<string, HTMLElement | undefined> }> = $state([]);\n</script>\n<sn-search bind:this={search} bind:value={query} />\n<sn-list bind:this={list}>{#each ["a", "b"] as row, index (row)}<sn-label title={row} bind:this={rows[index]} />{/each}</sn-list>\n<sn-tab-group bind:this={tip}><p>Share</p></sn-tab-group>\n<sn-actions bind:this={tip}><button>Archive</button></sn-actions>\n<div bind:this={box}></div>\n{#each groups as { id, rows: cells }, group (id)}{#each cells as cell (cell)}<sn-link bind:this={table[group].links[cell.name]} />{/each}{/each}\n<sn-link bind:this={() => box, (value) => (box = value)} />',
    );
    expect(code).toContain(
      "<SvelteNative_SnSearch {@attach SvelteNative_bindThis({ get: () => search, set: (SvelteNative_element) => (search = SvelteNative_element) })} bind:value={query} />",
    );
    expect(code).toContain(
      '<SvelteNative_SnList {@attach SvelteNative_bindThis({ get: () => list, set: (SvelteNative_element) => (list = SvelteNative_element) })}>{#each ["a", "b"] as row, index (row)}<SvelteNative_SnRow><SvelteNative_SnLabel title={row} {@attach SvelteNative_bindThis({ get: (index) => rows?.[index], set: (SvelteNative_element, index) => (rows[index] = SvelteNative_element), parts: () => [index] })} /></SvelteNative_SnRow>{/each}</SvelteNative_SnList>',
    );
    expect(code).toContain(
      "<SvelteNative_SnLink {@attach SvelteNative_bindThis({ get: (cell, group) => table?.[group]?.links?.[cell.name], set: (SvelteNative_element, cell, group) => (table[group].links[cell.name] = SvelteNative_element), parts: () => [cell, group] })} />",
    );
    expect(code).toContain(
      "<SvelteNative_SnLink {@attach SvelteNative_bindThis({ get: () => (() => box)(), set: (SvelteNative_element) => (((value) => (box = value))(SvelteNative_element)) })} />",
    );
    expect(code).toContain(
      '<SvelteNative_Placeholder name={"sn-tab-group"} ><p>Share</p>',
    );
    expect(code).toContain(
      "<SvelteNative_SnActions {@attach SvelteNative_bindThis({ get: () => tip, set: (SvelteNative_element) => (tip = SvelteNative_element) })}><button>Archive</button>",
    );
    expect(code).toContain("<div bind:this={box}></div>");
    expect(code).not.toMatch(/<SvelteNative_[^>]*bind:this/);
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("rejects a platform element that a web build reaches", async () => {
    await expect(
      transform(
        "<div>\n  <ios:glass-effect><p>Glass</p></ios:glass-effect>\n</div>",
      ),
    ).rejects.toThrow(
      "Test.svelte:2:4: <ios:glass-effect> is for iOS only, so a web build can't include it.",
    );
  });

  it("shows a placeholder for a platform element when platformMarkup is placeholder", async () => {
    const processed = await svelteNativeWebPreprocess({
      platformMarkup: "placeholder",
    }).markup?.({
      content:
        '<div>\n  <ios:glass-effect><p>Glass</p></ios:glass-effect>\n  <p ios:image-scale="large" color="red">Text</p>\n</div>',
      filename: "Test.svelte",
    });
    const code = processed?.code ?? "";
    expect(code).toContain(
      '<SvelteNative_Placeholder name={"ios:glass-effect"} />',
    );
    expect(code).not.toContain("ios:image-scale");
    expect(code).not.toContain("<p>Glass</p>");
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code, { generate })).not.toThrow();
  });

  it("turns an element without a web version into a placeholder with its children", async () => {
    const code = await transform(
      '<script lang="ts">\n  let shape: HTMLElement | undefined = $state();\n</script>\n<sn-tab-group bind:this={shape} /><sn-bar><p>Bar</p></sn-bar>',
    );
    expect(code).toContain(
      '<SvelteNative_Placeholder name={"sn-tab-group"}  />',
    );
    expect(code).toContain(
      '<SvelteNative_Placeholder name={"sn-bar"}><p>Bar</p></SvelteNative_Placeholder>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("lowers bind:selection on a text field and drops bindings only native has", async () => {
    const code = await transform(
      '<script lang="ts">\n  let range = $state({ start: 0, end: 0 });\n  let row = $state(0);\n  let text = $state("");\n</script>\n<textarea bind:value={text} bind:selection={range}></textarea><p bind:scrollid={row}>Row</p>',
    );
    expect(code).toContain(
      "<textarea bind:value={text} {@attach SvelteNative_controls.selection({ get: () => range, set: (SvelteNative_element) => (range = SvelteNative_element) })}></textarea>",
    );
    expect(code).toContain("<p >Row</p>");
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("leaves out platform elements in branches for other platforms", async () => {
    const code = await transform(
      '<script>\n  import { platform } from "@sveltenative/core/platform";\n</script>\n<sn-list>{#if platform === "ios"}<ios:tip><p>Tip</p></ios:tip>{:else if platform === "android"}<android:ripple />{:else}<p>Row</p>{/if}</sn-list>',
    );
    expect(code).toContain(
      '{#if platform === "ios"}{:else if platform === "android"}{:else}<SvelteNative_SnRow><p>Row</p></SvelteNative_SnRow>{/if}',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("renames testid on HTML elements", async () => {
    expect(await transform('<button testid="save">Save</button>')).toBe(
      '<button data-testid="save">Save</button>',
    );
  });

  it("lowers static modifiers to an inline style after the element's own", async () => {
    expect(
      await transform(
        '<div style="color: red" padding radius={12} opacity="0.5">One</div>',
      ),
    ).toBe(
      '<div style="color: red; padding-top: 16px; padding-inline-start: 16px; padding-bottom: 16px; padding-inline-end: 16px; border-radius: 12px; contain: paint; opacity: 0.5"   >One</div>',
    );
  });

  it("lowers dynamic modifiers through the runtime helper", async () => {
    const code = await transform(
      '<script lang="ts">\n  let on = $state(false);\n</script>\n<sn-control-group padding={8} hidden={on}>One</sn-control-group><div disabled={on}>Two</div>',
    );
    expect(code).toContain("import SvelteNative_modifiers from");
    expect(code).toContain(
      '<SvelteNative_SnControlGroup style={SvelteNative_modifiers.style(undefined, { "padding": (8), "hidden": (on) })} >',
    );
    expect(code).toContain(
      '<div {...SvelteNative_modifiers.disabled((on))} style={SvelteNative_modifiers.style(undefined, { "disabled": (on) })}>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("leaves the web components' own HTML attributes alone", async () => {
    const processed = await preprocessor.markup?.({
      content: '<header class="sn-bar" hidden={isBarHidden}></header>',
      filename: path.join(
        import.meta.dirname,
        "../src/dom/elements/SnScreen.svelte",
      ),
    });
    expect(processed).toBeUndefined();
  });

  it("keeps disabled on controls that support it and disables other elements through the runtime helper", async () => {
    const code = await transform(
      "<button disabled>Go</button><div disabled>Box</div>",
    );
    expect(code).toContain(
      '<button disabled>Go</button><div {...SvelteNative_modifiers.disabled(true)} style="pointer-events: none">Box</div>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("passes disabled on to native components", async () => {
    const code = await transform(
      '<script lang="ts">\n  let on = $state(false);\n</script>\n<sn-link disabled>Go</sn-link><sn-control-group disabled={on}><button>Inside</button></sn-control-group>',
    );
    expect(code).toContain(
      '<SvelteNative_SnLink disabled={true} style="pointer-events: none">Go</SvelteNative_SnLink>',
    );
    expect(code).toContain(
      '<SvelteNative_SnControlGroup disabled={(on)} style={SvelteNative_modifiers.style(undefined, { "disabled": (on) })}>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("lowers modifier events and native bindings to attachments on the element or the component's root", async () => {
    const code = await transform(
      '<script lang="ts">\n  let row: number | null = $state(null);\n  let field: string | null = $state(null);\n  let on = $state(false);\n</script>\n<div class="overflow-y-auto" bind:scrollid={row} scrolldisabled={on} onsnscrollphase={() => {}}>{#each [1, 2] as item (item)}<p tag={item}>Row</p>{/each}</div><sn-control-group bind:focus={field} onresize={() => {}}><input focusid="email" bind:focused={on} /></sn-control-group><sn-list onscrollidchange={() => {}}><p>Row</p></sn-list><sn-label focused={on} /><sn-table-row tag={1} />',
    );
    expect(code).toContain("import SvelteNative_behaviors from");
    expect(code).toContain(
      '<div {@attach SvelteNative_behaviors.scroll({ id: { get: () => row, set: (SvelteNative_element) => (row = SvelteNative_element) }, disabled: () => (on), phase: true })} {@attach SvelteNative_behaviors.scroller} class="overflow-y-auto"   onsnscrollphase={() => {}}>{#each [1, 2] as item (item)}<p {@attach SvelteNative_behaviors.tag(() => (item))} >Row</p>{/each}</div>',
    );
    expect(code).toContain(
      '<SvelteNative_SnControlGroup {@attach SvelteNative_behaviors.focus({ scope: { get: () => field, set: (SvelteNative_element) => (field = SvelteNative_element) } })} {@attach SvelteNative_behaviors.resize}  onresize={() => {}}><input {@attach SvelteNative_behaviors.focus({ id: () => "email", focused: { get: () => on, set: (SvelteNative_element) => (on = SvelteNative_element) } })}   /></SvelteNative_SnControlGroup>',
    );
    expect(code).toContain(
      "<SvelteNative_SnList {@attach SvelteNative_behaviors.scroll({ id: { get: () => undefined }, isNearest: true })} onscrollidchange={() => {}}>",
    );
    expect(code).toContain(
      "<SvelteNative_SnLabel {@attach SvelteNative_behaviors.focus({ focused: { get: () => (on) } })}  />",
    );
    expect(code).toContain("<SvelteNative_SnTableRow tag={1} />");
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("compiles prototype names in lookup values like any unknown value", async () => {
    const code = await transform(
      '<div design="constructor" weight="toString" font="__proto__" scaleanchor="hasOwnProperty" scale={2} color="toString" padding>One</div>',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    expect(await renderOf(code)).not.toMatch(/function|native code/);
  });

  it("keeps a single-quoted style that holds double quotes", async () => {
    const code = await transform(
      `<div style='font-family: "Inter" &amp; more' padding>One</div>`,
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    expect(await renderOf(code)).toContain(
      'style="font-family: &quot;Inter&quot; &amp; more; padding-top: 16px;',
    );
  });

  it("keeps the style of a spread that the modifiers follow", async () => {
    const script =
      '<script lang="ts">\n  let { rest }: { rest: Record<string, unknown> } = $props();\n</script>\n';
    const after = await transform(`${script}<div {...rest} padding>One</div>`);
    expect(
      await renderOf(after, { rest: { style: "color: red", id: "one" } }),
    ).toBe(
      '<div style="color: red; padding-top: 16px; padding-inline-start: 16px; padding-bottom: 16px; padding-inline-end: 16px" id="one">One</div>',
    );
    const between = await transform(
      `${script}<div style="color: blue" {...rest} padding>One</div>`,
    );
    expect(await renderOf(between, { rest: { style: "color: red" } })).toMatch(
      /style="color: red; padding-top/,
    );
    expect(await renderOf(between, { rest: {} })).toMatch(
      /style="color: blue; padding-top/,
    );
    const before = await transform(
      `${script}<div {...rest} style="color: blue" padding>One</div>`,
    );
    expect(await renderOf(before, { rest: { style: "color: red" } })).toMatch(
      /style="color: blue; padding-top/,
    );
  });
});

function onclick(): void {}

describe("forwarded props", () => {
  it("keeps attachments, handlers, and the modifiers HTML shares, and drops the rest", () => {
    const attachment = Symbol("attachment");
    expect(
      modifierHelpers.forwarded({
        onclick,
        "aria-label": "Stack",
        role: "group",
        rowspacing: 8,
        onrefresh: "later",
        [attachment]: onclick,
      }),
    ).toEqual({
      onclick,
      "aria-label": "Stack",
      role: "group",
      [attachment]: onclick,
    });
  });
});

describe("native CSS functions on the web", () => {
  it("turns the native theme functions into CSS", () => {
    expect(
      webCSS(
        ".a { border-width: hairlineWidth(); color: platformColor(label); width: calc(2px * pixelRatio()); font-size: calc(1rem * clamp(0.8, fontScale(), 3)); inset: roundToNearestPixel(calc(10px / 3)); }",
      ),
    ).toBe(
      ".a { border-width: var(--sn-hairline); color: light-dark(#000000, #ffffff); width: calc(2px * var(--sn-pixel-ratio)); font-size: calc(1rem * clamp(0.8, 1, 3)); inset: round(calc(10px / 3), var(--sn-hairline)); }",
    );
  });

  it("leaves a color it doesn't know alone", () => {
    expect(webCSS("color: platformColor(sparkle);")).toBe(
      "color: platformColor(sparkle);",
    );
  });
});

function swift(file: string): string {
  return readFileSync(`Sources/SvelteNative/${file}.swift`, "utf8");
}

function quoted(list = ""): Array<string> {
  return Array.from(list.matchAll(/"([^"]+)"/g), (match) => match[1] ?? "");
}

describe("split columns", () => {
  it("leave out the children that native leaves out of a split", () => {
    const node = swift("Node");
    const presenting = swift("Presentations");
    expect(presenting).toContain("static let names: Set<String> = hoisted\n");
    const hoisted = /static let hoisted: Set<String> = \[([^\]]*)\]/.exec(
      presenting,
    )?.[1];
    const listed =
      /static let attachments: Set<String> = Presenting\.names\.union\(\[([^\]]*)\]\)/.exec(
        node,
      )?.[1];
    expect(new Set([...quoted(hoisted), ...quoted(listed)])).toEqual(
      attachments,
    );
    expect(node).toContain(
      "!Self.attachments.contains(child.name) && (!(Self.slots[name]?.contains(child.name) ?? false) || child.labelsControl)\n            && !child.isSlotted && !isRemoved(child) && !(child.isPositioned && layers(child))",
    );
    expect(swift("Navigation")).toContain(
      "let columns = node.renderedChildren.filter { $0.kind == .element }",
    );
    expect(
      quoted(/static let slots[^\n]*\n([\s\S]*?)\n {4}\]/.exec(node)?.[1]),
    ).not.toContain("sn-split");
    expect(
      quoted(
        /static let names: Set<String> = (\[[^\]]*\])/.exec(swift("Box"))?.[1],
      ),
    ).not.toContain("sn-split");
  });

  it("read slots, removed, and position from a child's attributes", () => {
    for (const name of attachments) expect(isSplitColumn(name, {})).toBe(false);
    expect(isSplitColumn("sn-screen", {})).toBe(true);
    expect(isSplitColumn("div", { removed: false })).toBe(true);
    expect(isSplitColumn("div", { removed: true })).toBe(false);
    expect(isSplitColumn("div", { slot: "extra" })).toBe(false);
    expect(isSplitColumn("div", { class: "absolute inset-0" })).toBe(false);
    expect(isSplitColumn("div", { class: "fixed" })).toBe(false);
    expect(isSplitColumn("div", { class: "md:absolute" })).toBe(true);
    expect(isSplitColumn("div", { style: "color: red; position: fixed" })).toBe(
      false,
    );
    expect(isSplitColumn("div", { style: "position: relative" })).toBe(true);
  });
});

describe("table column widths", () => {
  it("takes points or a range of points", () => {
    expect(modifierHelpers.columnWidth(80)).toBe(
      "min-inline-size: 80px; inline-size: 80px; max-inline-size: 80px",
    );
    expect(modifierHelpers.columnWidth({ min: 120, ideal: 200 })).toBe(
      "min-inline-size: 120px; inline-size: 200px",
    );
    expect(modifierHelpers.columnWidth({ max: 90 })).toBe(
      "inline-size: 90px; max-inline-size: 90px",
    );
    expect(modifierHelpers.columnWidth({ min: -4 })).toBe(
      "min-inline-size: 0px",
    );
  });

  it("ignores anything that isn't a finite number", () => {
    for (const width of [
      undefined,
      null,
      "80",
      "100px; background: red",
      NaN,
      Infinity,
      [80],
      { min: "1px; color: red", ideal: "calc(1px)", max: "url(x)" },
      { ideal: { toString: () => "1px" } },
    ])
      expect(modifierHelpers.columnWidth(width)).toBeUndefined();
  });
});

describe("presentation options", () => {
  it("turns detents into heights and drops the ones native drops", () => {
    expect(
      modifierHelpers
        .detents(["medium", "large", { fraction: 0.25 }, { points: 300 }])
        .map((detent) => [detent.css, detent.pixels(848)]),
    ).toEqual([
      ["calc((100dvh - 48px) * 0.5)", 400],
      ["calc((100dvh - 48px) * 1)", 800],
      ["calc((100dvh - 48px) * 0.25)", 200],
      ["min(300px, 100dvh - 48px)", 300],
    ]);
    expect(modifierHelpers.detents([{ points: 2000 }])[0]?.pixels(848)).toBe(
      800,
    );
  });

  it("falls back to large when no detent is a whole value", () => {
    for (const detents of [
      undefined,
      "medium",
      [],
      ["huge", { fraction: 0 }, { fraction: 1.5 }, { points: -1 }],
      [{ points: "300px; background: red" }, { fraction: "0.5" }],
      [{ points: Infinity }, { fraction: NaN }, null, [300]],
    ])
      expect(
        modifierHelpers.detents(detents).map((detent) => detent.css),
      ).toEqual(["calc((100dvh - 48px) * 1)"]);
  });

  it("draws a presentation background from colors, materials, and glass", () => {
    expect(modifierHelpers.presentationBackground("clear")).toBe(
      "background: transparent",
    );
    expect(modifierHelpers.presentationBackground({ glass: "regular" })).toBe(
      modifierHelpers.presentationBackground("regularMaterial"),
    );
    expect(modifierHelpers.presentationBackground({ glass: "clear" })).toBe(
      modifierHelpers.presentationBackground("ultraThinMaterial"),
    );
    for (const value of [undefined, "red; display: none", "url(x)", 4])
      expect(modifierHelpers.presentationBackground(value)).toBeUndefined();
  });
});

describe("modifier styles", () => {
  it("matches the native box model order and units", () => {
    expect(
      cssOf({
        padding: { horizontal: 20, top: 4 },
        margin: "auto",
        width: 100,
        maxheight: "infinity",
        background: "red",
        color: "secondary",
        shadow: 6,
        border: "separator",
        scale: 2,
        scaleanchor: "topLeading",
        offset: { x: 4 },
      }),
    ).toBe(
      [
        "width: 100px",
        "max-height: none",
        "block-size: -webkit-fill-available",
        "block-size: stretch",
        "padding-top: 4px",
        "padding-inline-start: 20px",
        "padding-bottom: 0px",
        "padding-inline-end: 20px",
        "margin-top: auto",
        "margin-inline-start: auto",
        "margin-bottom: auto",
        "margin-inline-end: auto",
        "border: 1px solid light-dark(rgb(60 60 67 / 0.29), rgb(84 84 88 / 0.65))",
        "color: var(--sn-secondary-label)",
        "background: light-dark(#ff3b30, #ff453a)",
        "transform-origin: 0 0",
        "transform: translate(0%, 0%) scale(2, 2) translate(0%, 0%) translate(4px, 0px)",
        "filter: drop-shadow(0px 0px 6px rgb(0 0 0 / 0.33))",
      ].join("; "),
    );
  });

  it("maps gradients and drops values CSS can't draw", () => {
    expect(
      cssOf({
        background: {
          radial: ["white", { color: "black", location: 0.5 }],
          endRadius: 40,
        },
        color: "red.gradient",
        clipshape: { d: "M0 0", viewBox: "0 0 1 1" },
      }),
    ).toBe(
      "background: radial-gradient(circle 40px at 50% 50%, #ffffff 0px, #000000 20px)",
    );
  });

  it("drops colors that would load a resource or add a layer", () => {
    expect(cssOf({ background: "rgb(0 0 0 / 0.5)" })).toBe(
      "background: rgb(0 0 0 / 0.5)",
    );
    expect(
      cssOf({
        background: "rgb(0 0 0 / 0) url(https://example.com/x)",
        color: "rgb(0 0 0) url(https://example.com/y)",
      }),
    ).toBe("");
    expect(
      cssOf({
        background: {
          linear: [
            "rgb(0 0 0) 0%), url(https://example.com/x), linear-gradient(rgb(0 0 0)",
            "white",
          ],
        },
      }),
    ).toBe("");
  });

  const prototypeKeys = [
    "constructor",
    "toString",
    "__proto__",
    "hasOwnProperty",
    "valueOf",
  ];

  it("treats prototype names in lookup values like any unknown value", () => {
    for (const key of prototypeKeys) {
      expect(
        cssOf({
          design: key,
          weight: key,
          font: key,
          textcase: key,
          blendmode: key,
          clipshape: key,
          colorscheme: key,
          touchaction: key,
          boxsizing: key,
        }),
      ).toBe("");
      expect(cssOf({ scale: 2, scaleanchor: key })).toBe(
        cssOf({ scale: 2, scaleanchor: "nowhere" }),
      );
      expect(cssOf({ rotation: 90, rotationanchor: key })).toBe(
        cssOf({ rotation: 90, rotationanchor: "nowhere" }),
      );
      expect(
        cssOf({ background: { linear: ["red", "blue"], start: key } }),
      ).toBe("");
      const colors = cssOf({
        color: key,
        background: key,
        tint: key,
        border: key,
      });
      expect(colors).not.toMatch(/function|native code|\{/);
    }
  });

  const hostile = [
    "rgb(0 0 0 / 0) url(https://example.com/x)",
    "rgb(calc(1) 0 0)",
    "rgb(0 0 0 / calc((1)))",
    "red; background: url(https://example.com/x)",
    "rgb(0 0 0); background: red",
    "red} body { background: red",
    "rgb(0 0 0 })",
    "url(https://example.com/x)",
    "expression(alert(1))",
    "rgb(expression(alert(1)))",
    String.raw`\72 ed`,
    String.raw`rgb(0 0 0 \2f 0)`,
    "rgb(0 0 0 /* x */)",
    "rgb(0 0 0 /*)",
    "red /* x */",
    "light-dark(red, blue) url(https://example.com/x)",
    "light-dark(red, url(https://example.com/x))",
    "light-dark(red, blue)), url(https://example.com/x), (red",
    "light-dark(red, rgb(0 0 0 /*))",
    "#fff;",
    "#fff url(x)",
    "var(--x)",
    "image(url(x))",
    '"red"',
  ];

  const families: Record<string, (value: string) => Record<string, unknown>> = {
    color: (value) => ({ color: value }),
    background: (value) => ({ background: value }),
    tint: (value) => ({ tint: value }),
    border: (value) => ({ border: value }),
    "border color": (value) => ({ border: { color: value, width: 2 } }),
    "ring color": (value) => ({ ring: { color: value, width: 2 } }),
    "shadow color": (value) => ({ shadow: { color: value, radius: 2 } }),
    "box shadow color": (value) => ({ boxshadow: { color: value, blur: 2 } }),
    "linear stop": (value) => ({ background: { linear: [value, "white"] } }),
    "radial stop": (value) => ({
      background: { radial: [{ color: value }, "white"] },
    }),
    "angular stop": (value) => ({ background: { angular: ["white", value] } }),
    "gradient start": (value) => ({
      background: { linear: ["red", "white"], start: value },
    }),
    "mask stop": (value) => ({
      mask: [{ linear: [{ color: value, location: 0 }, { color: "black" }] }],
    }),
    "mask size": (value) => ({
      mask: [{ radial: [{ color: "black" }], size: value }],
    }),
    "mask shape": (value) => ({
      mask: [{ radial: [{ color: "black" }], shape: value }],
    }),
    "mask image": (value) => ({ mask: [{ image: value, url: value }] }),
    "anchor name": (value) => ({ anchorname: value }),
    "position anchor": (value) => ({ positionanchor: value }),
    design: (value) => ({ design: value }),
    weight: (value) => ({ weight: value }),
    font: (value) => ({ font: value }),
    "text case": (value) => ({ textcase: value }),
    "blend mode": (value) => ({ blendmode: value }),
    "touch action": (value) => ({ touchaction: value }),
    "color scheme": (value) => ({ colorscheme: value }),
    "box sizing": (value) => ({ boxsizing: value }),
    "clip shape": (value) => ({ clipshape: value }),
    width: (value) => ({ width: value }),
    height: (value) => ({ maxheight: value }),
    margin: (value) => ({ margin: value }),
    radius: (value) => ({ radius: value }),
    opacity: (value) => ({ opacity: value }),
    "z-index": (value) => ({ zindex: value }),
    offset: (value) => ({ offset: { x: value, y: value } }),
    rotation: (value) => ({ rotation: value }),
    blur: (value) => ({ blur: value }),
    "line box": (value) => ({ linebox: value }),
    "aspect ratio": (value) => ({ aspectratio: value }),
  };

  it.each(Object.entries(families))(
    "emits no style for a hostile %s",
    (_, family) => {
      for (const value of hostile) expect(cssOf(family(value)), value).toBe("");
    },
  );

  it("keeps hostile text out of padding, which treats any other string as the default", () => {
    for (const value of hostile)
      expect(cssOf({ padding: value })).toBe(cssOf({ padding: true }));
  });
});

type Diagnostic = { level: string; message: string };

const repository = path.resolve(import.meta.dirname, "..");

type BuildOptions = {
  isStrict?: boolean;
  platform?: Platform;
  folder?: string;
  args?: Array<string>;
  kit?: string;
  web?: string;
};

const configs = {
  native: ({ isStrict = false, platform = "ios" }: BuildOptions) =>
    `import { svelte } from "@sveltejs/vite-plugin-svelte";\nimport { tailwind } from ${JSON.stringify(path.join(repository, "src/tailwind/vite.ts"))};\nimport { svelteNative } from ${JSON.stringify(path.join(repository, "src/vite.ts"))};\nconst plugins = [svelte(), tailwind({ css: "src/app.css", strict: ${String(isStrict)} }), svelteNative({ entry: "src/main.ts", outFile: "out/app.js", platform: ${JSON.stringify(platform)} })];\n`,
  web: ({ isStrict = false, kit = "{}", web = "{}" }: BuildOptions) =>
    `import { svelteNativeWeb } from ${JSON.stringify(path.join(repository, "src/dom/vite.ts"))};\nconst plugins = await svelteNativeWeb({ tailwind: { css: "src/app.css", strict: ${String(isStrict)} }, kit: ${kit}, ...${web} });\n`,
};

const recorder = String.raw`import { appendFileSync } from "node:fs";
const record = (level, message) => appendFileSync("diagnostics.jsonl", JSON.stringify({ level, message }) + "\n");
export default {
  logLevel: "silent",
  plugins: [...plugins, { name: "record", buildEnd(error) { if (error != null) record("error", error.message); } }],
  build: { rolldownOptions: { onLog(level, log) { if (log.plugin?.startsWith("sveltenative") === true) record(level, log.message); } } },
  resolve: { alias: { "@sveltenative/core": ${JSON.stringify(path.join(repository, "src"))} } },
};
`;

async function buildOf(
  target: keyof typeof configs,
  files: Record<string, string>,
  options: BuildOptions = {},
): Promise<{
  diagnostics: Array<Diagnostic>;
  output: string;
  files: Array<string>;
}> {
  const scratch = path.join(repository, "build");
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(path.join(scratch, `app-${target}-`));
  const app = path.join(root, options.folder ?? "");
  const project: Record<string, string> = {
    "src/app.css": '@import "tailwindcss";\n',
    "src/main.ts":
      'import { mountApp } from "@sveltenative/core";\nimport App from "./App.svelte";\n\nmountApp(App);\n',
    "vite.config.js": `${configs[target](options)}${recorder}`,
    ...files,
  };
  for (const [name, text] of Object.entries(project)) {
    mkdirSync(path.dirname(path.join(app, name)), { recursive: true });
    writeFileSync(path.join(app, name), text);
  }
  try {
    const failure = await new Promise<string | null>((resolve) => {
      execFile(
        process.execPath,
        [
          path.join(repository, "node_modules/vite/bin/vite.js"),
          "build",
          ...(options.args ?? []),
        ],
        { cwd: root },
        (error, _stdout, stderr) => {
          resolve(error == null ? null : `${error.message}\n${stderr}`);
        },
      );
    });
    const files = globSync(
      [".sveltenative/web/src/**", ".sveltenative/web/.svelte-kit/output/**"],
      { cwd: app, withFileTypes: true },
    )
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path.relative(app, path.join(entry.parentPath, entry.name)),
      );
    const output = globSync(
      [
        "out/**/*.js",
        ".sveltenative/web/.svelte-kit/output/**/*.js",
        ".sveltenative/web/.svelte-kit/output/**/*.css",
        ".sveltenative/web/.svelte-kit/output/client/**/*.png",
      ],
      { cwd: app },
    )
      .map((file) => readFileSync(path.join(app, file), "utf8"))
      .join("\n");
    const log = path.join(root, "diagnostics.jsonl");
    if (!existsSync(log)) {
      if (failure != null)
        throw new Error(`The ${target} build failed: ${failure}`);
      return { diagnostics: [], output, files };
    }
    const diagnostics = readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((line) => {
        const { level, message } = JSON.parse(line) as Diagnostic;
        const lines = message.split("\n");
        return {
          level,
          message: lines
            .filter((text) => !text.trimStart().startsWith("at "))
            .join("\n"),
        };
      });
    return { diagnostics, output, files };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function diagnosticsOf(
  target: keyof typeof configs,
  files: Record<string, string>,
  isStrict = false,
): Promise<Array<Diagnostic>> {
  const { diagnostics } = await buildOf(target, files, { isStrict });
  return diagnostics;
}

const rejected = [
  "font-[450]",
  "text-justify",
  "sepia",
  "invert-50",
  "backdrop-grayscale",
  "ease-[steps(4)]",
  "duration-[var(--missing)]",
  "bg-linear-[45deg]",
  "font-[Comic_Sans]",
  "mask-conic-from-50%",
  "mask-[url(x)]",
  "mask-radial-at-[10%_20%]",
  "columns-2",
  "sr-only",
  "bg-blu-500",
];

const app = {
  "src/App.svelte": [
    '<script lang="ts">',
    '  import { tone } from "./tone.svelte.ts";',
    "",
    "  let on = $state(false);",
    "</script>",
    "",
    `<p class="p-2 ${rejected.join(" ")}">One</p>`,
    '<p class={on ? "columns-3" : "p-2"}>Two</p>',
    "<p class:columns-5={on} class={tone(on)}>Three</p>",
    "",
  ].join("\n"),
  "src/tone.svelte.ts":
    'function cn(...parts: Array<string | false>): string {\n  return parts.filter((part) => part !== false).join(" ");\n}\n\nexport function tone(on: boolean): string {\n  return cn("p-2", on && "columns-4");\n}\n',
};

const clean = {
  "src/App.svelte":
    '<script lang="ts">\n  let on = $state(false);\n</script>\n\n<p class="p-2 text-center font-bold">One</p>\n<p class={on ? "text-red-500" : "text-blue-500"}>Two</p>\n',
};

describe("svelteNativeWeb() class checks", () => {
  const builds = {
    native: new Array<Diagnostic>(),
    web: new Array<Diagnostic>(),
    nativeStrict: new Array<Diagnostic>(),
    webStrict: new Array<Diagnostic>(),
    nativeClean: new Array<Diagnostic>(),
    webClean: new Array<Diagnostic>(),
  };

  beforeAll(async () => {
    const [native, web, nativeStrict, webStrict, nativeClean, webClean] =
      await Promise.all([
        diagnosticsOf("native", app),
        diagnosticsOf("web", app),
        diagnosticsOf("native", app, true),
        diagnosticsOf("web", app, true),
        diagnosticsOf("native", clean, true),
        diagnosticsOf("web", clean, true),
      ]);
    Object.assign(builds, {
      native,
      web,
      nativeStrict,
      webStrict,
      nativeClean,
      webClean,
    });
  }, 120_000);

  it.each(rejected)("warns about %s as the native build does", (name) => {
    const { native, web } = builds;
    const about = (diagnostics: Array<Diagnostic>): Array<Diagnostic> =>
      diagnostics.filter(({ message }) => message.includes(`"${name}"`));
    expect(about(native)).toEqual([
      { level: "warn", message: expect.stringContaining(name) as string },
    ]);
    expect(about(web)).toEqual(about(native));
  });

  it("reads the same class expressions as the native build", () => {
    const { native, web } = builds;
    const messages = native.map(({ message }) => message);
    expect(messages).toContainEqual(
      expect.stringContaining('"columns-3" in src/App.svelte'),
    );
    expect(messages).toContainEqual(
      expect.stringContaining('"columns-4" in src/tone.svelte.ts'),
    );
    expect(messages.join("\n")).not.toContain("columns-5");
    expect(web).toEqual(native);
  });

  it("fails a strict build with the native build's error", () => {
    const { nativeStrict, webStrict } = builds;
    expect(nativeStrict).toEqual([
      {
        level: "error",
        message: expect.stringContaining(
          "Strict mode doesn't allow these classes:",
        ) as string,
      },
    ]);
    expect(webStrict).toEqual(nativeStrict);
  });

  it("builds supported classes clean in strict mode", () => {
    expect(builds.nativeClean).toEqual([]);
    expect(builds.webClean).toEqual([]);
  });
});

const probe = {
  "src/probe.ts":
    'import { mountApp } from "@sveltenative/core";\nimport Probe from "./Probe.svelte";\n\nmountApp(Probe);\n',
  "src/Probe.svelte":
    '<script lang="ts">\n  import App from "./App.svelte";\n  import Report from "./Report.svelte";\n</script>\n\n<App />\n<Report />\n',
  "src/Report.svelte": [
    '<script module lang="ts">',
    "  const waiting: Array<() => void> = [];",
    "",
    "  async function meet(): Promise<void> {",
    "    const { promise, resolve } = Promise.withResolvers<void>();",
    "    waiting.push(resolve);",
    "    if (waiting.length === 2) for (const release of waiting.splice(0)) release();",
    "    return promise;",
    "  }",
    "</script>",
    "",
    '<script lang="ts">',
    '  import { page } from "@sveltenative/core/kit/state.ts";',
    '  import { history } from "@sveltenative/core/kit";',
    "",
    '  if (page.url.searchParams.has("pair")) await meet();',
    '  const titles = history.entries.map((entry) => entry.title).join(" > ");',
    "</script>",
    "",
    '<p data-testid="probe">{page.url.pathname}: {titles}</p>',
    "",
  ].join("\n"),
  "vite.config.js": `import { svelteNativeWeb } from ${JSON.stringify(path.join(repository, "src/dom/vite.ts"))};\nimport { icons } from ${JSON.stringify(path.join(repository, "test/dom/icons.ts"))};\nimport { images } from ${JSON.stringify(path.join(repository, "test/dom/images.ts"))};\nexport default {\n  logLevel: "silent",\n  cacheDir: "node_modules/.vite",\n  ssr: { optimizeDeps: { noDiscovery: true } },\n  plugins: [await svelteNativeWeb({ kit: { compilerOptions: { experimental: { async: true } } }, entry: "src/probe.ts", icons, images })],\n  resolve: { alias: { "@sveltenative/core": ${JSON.stringify(path.join(repository, "src"))} } },\n};\n`,
  "src/hooks.server.ts":
    'export async function handle({ event, resolve }) {\n  const response = await resolve(event);\n  response.headers.set("x-app-hook", "ran");\n  return response;\n}\n',
  "serve.js":
    'import { createServer } from "vite";\n\nconst server = await createServer({ server: { port: 0 } });\nawait server.listen();\nprocess.stdout.write(server.resolvedUrls.local[0] + "\\n");\n',
};

describe("the web host", () => {
  const host = {
    root: "",
    base: "",
    errors: "",
    server: null as ChildProcess | null,
  };

  beforeAll(async () => {
    const scratch = path.join(repository, "build");
    mkdirSync(scratch, { recursive: true });
    host.root = mkdtempSync(path.join(scratch, "requests-"));
    const layoutRoute = path.join(repository, "test/dom/src/routes/layout");
    cpSync(path.join(repository, "test/dom/src"), path.join(host.root, "src"), {
      recursive: true,
      filter: (source) => source !== layoutRoute,
    });
    for (const [name, text] of Object.entries(probe))
      writeFileSync(path.join(host.root, name), text);
    const server = spawn(process.execPath, ["serve.js"], {
      cwd: host.root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    host.server = server;
    server.stderr.setEncoding("utf8");
    server.stderr.on("data", (text: string) => {
      host.errors += text;
    });
    server.stdout.setEncoding("utf8");
    const [line] = (await once(server.stdout, "data")) as [string];
    host.base = line.trim();
  }, 60_000);

  afterAll(() => {
    host.server?.kill();
    rmSync(host.root, { recursive: true, force: true });
  });

  async function probeOf(pathname: string): Promise<string | undefined> {
    const response = await fetch(new URL(pathname, host.base));
    const html = await response.text();
    return /<p data-testid="probe">([^<]*)<\/p>/.exec(html)?.[1];
  }

  it("renders requests at once, each with its own router", async () => {
    await probeOf("/");
    expect(
      await Promise.all([
        probeOf("/settings?pair"),
        probeOf("/messages/1?pair"),
      ]),
    ).toEqual(["/settings: Settings", "/messages/1: Inbox > Engine notes"]);
  }, 60_000);

  it("doesn't run the app's server hooks", async () => {
    const response = await fetch(new URL("/settings", host.base));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-app-hook")).toBeNull();
  }, 60_000);

  it("logs an icon name that isn't in the icon table while developing, draws nothing, and renders the rest of the route", async () => {
    const response = await fetch(new URL("/icons/unknown", host.base));
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).not.toContain('<img src="x"');
    expect(html).toContain('data-testid="unknown"');
    expect(html).toContain('<p data-testid="probe">');
    expect(host.errors).toContain('sn-icon: "<img src=');
    expect(host.errors).toContain("icons.include");
  }, 60_000);

  it("resolves asset names while developing and logs one that isn't in the catalog", async () => {
    const response = await fetch(new URL("/images/assets", host.base));
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toMatch(
      /srcset="[^"]*\/Assets\.xcassets\/Logo\.imageset\/logo@2x\.png[^"]* 2x, /,
    );
    expect(html).not.toContain('src="asset:');
    expect(host.errors).toContain(
      'img: "asset:../Logo" isn\'t an image set in the asset catalog, so it draws nothing.',
    );
    expect(host.errors).not.toContain(
      "LogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogoLogo",
    );
  }, 60_000);

  it("opens a deep link in its own tab after a request for another tab", async () => {
    expect(await probeOf("/settings")).toBe("/settings: Settings");
    expect(await probeOf("/messages/2")).toBe(
      "/messages/2: Inbox > Compiler draft",
    );
  }, 60_000);
});

describe("the web preprocess with add-on components", () => {
  const added = svelteNativeWebPreprocess({
    components: [
      {
        name: "chart",
        component: "/addon/Chart.svelte",
        attributes: ["legend", "xselection"],
      },
      {
        name: "barmark",
        component: "/addon/Mark.svelte",
        attributes: ["x", "y", "opacity", "label"],
        props: { mark: "bar" },
      },
    ],
  });

  it("imports the add-on's components, passes each one its fixed props, and lowers only modifiers", async () => {
    const processed = await added.markup?.({
      content:
        '<script>\n  let picked = $state(null);\n</script>\n<chart testid="sales" height={220} legend="bottom" bind:xselection={picked}><barmark x="Jan" y={3} opacity={0.5} label="Jan" /></chart>',
      filename: "Test.svelte",
    });
    const code = processed?.code ?? "";
    expect(code).toContain(
      'import SvelteNative_chart from "/addon/Chart.svelte";',
    );
    expect(code).toContain(
      'import SvelteNative_barmark from "/addon/Mark.svelte";',
    );
    expect(code).toContain(
      '<SvelteNative_chart testid="sales" style="height: 220px" legend="bottom" bind:xselection={picked}>',
    );
    expect(code).toContain(
      '<SvelteNative_barmark mark={"bar"} x="Jan" y={3} opacity={0.5} label="Jan" />',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code, { generate })).not.toThrow();
  });

  it("leaves the add-on's elements alone without the option", async () => {
    expect(await transform('<chart legend="bottom"></chart>')).toBeUndefined();
  });
});

describe("svelteNativeWeb()", () => {
  it("stops the build when svelteNative() is also configured", async () => {
    await expect(
      resolveConfig(
        {
          configFile: false,
          root: "test/dom",
          plugins: [
            svelteNativeWeb(),
            svelteNative({ outFile: "build/dom-conflict.js" }),
          ],
        },
        "build",
      ),
    ).rejects.toThrow("remove svelteNative() from this config");
  }, 60_000);
});

function byName(left: string, right: string): number {
  return left.localeCompare(right);
}

describe("svelteNativeWeb() host tree", () => {
  const build = { output: "", files: new Array<string>() };

  beforeAll(async () => {
    const { output, files } = await buildOf("web", {
      "src/App.svelte": "<p>App</p>\n",
      "src/routes/+page.svelte": "<p>Home</p>\n",
      "src/routes/settings/+page.svelte": "<p>Settings</p>\n",
      "src/hooks.server.ts":
        'export function handle(): never {\n  throw new Error("app-server-hook");\n}\n',
      "static/robots.txt": "User-agent: *\n",
    });
    Object.assign(build, { output, files });
  }, 120_000);

  it("passes SvelteKit no files option", async () => {
    const { sveltekit } = await import("@sveltejs/kit/vite");
    await svelteNativeWeb();
    const options = vi.mocked(sveltekit).mock.lastCall?.[0];
    expect(options).toBeDefined();
    expect(options).not.toHaveProperty("files");
  });

  it("writes the host routes and app.html into .sveltenative/web", () => {
    const generated = path.join(".sveltenative", "web", "src");
    const routes = path.join(repository, "src/dom/host/routes");
    const expected = [
      "app.html",
      ...globSync("**/+*", { cwd: routes }).map((file) =>
        path.join("routes", file),
      ),
    ].map((name) => path.join(generated, name));
    expect(expected).toContain(
      path.join(generated, "routes", "[...path]", "+page.svelte"),
    );
    expect(
      build.files.filter((file) => file.startsWith(generated)).toSorted(byName),
    ).toEqual(expected.toSorted(byName));
  });

  it("serves the app's static folder", () => {
    expect(build.files).toContain(
      path.join(".sveltenative/web/.svelte-kit/output/client/robots.txt"),
    );
  });

  it("leaves out the app's server hooks and doesn't route its src/routes", () => {
    expect(build.output).toContain("<p>Settings</p>");
    expect(build.output).not.toContain("app-server-hook");
    const nodes = path.join(
      ".sveltenative/web/.svelte-kit/output/server/nodes",
    );
    expect(
      build.files
        .filter((file) => path.dirname(file) === nodes)
        .map((file) => path.basename(file))
        .toSorted(byName),
    ).toEqual(["0.js", "1.js", "2.js"]);
  });
});

const appFiles = {
  "src/App.svelte":
    '<script>\n  import { popToRoot } from "$app/navigation";\n  import { secret } from "./lib/server/secret.ts";\n  import { data } from "./data.server.ts";\n</script>\n\n<p>{secret} {data}</p>\n<button onclick={popToRoot}>app-pop-to-root</button>\n',
  "src/lib/server/secret.ts": 'export const secret = "app-lib-server";\n',
  "src/data.server.ts": 'export const data = "app-server-module";\n',
  "src/service-worker.ts":
    'import { assets } from "$app/manifest";\n\nself.addEventListener("install", () => {\n  console.log("app-service-worker", assets);\n});\n',
  "src/error.html":
    "<!doctype html>\n<p>app-error-page %sveltekit.status% %sveltekit.error.message%</p>\n",
};

type Build = Awaited<ReturnType<typeof buildOf>>;

const emptyBuild: Build = { diagnostics: [], output: "", files: [] };

describe("svelteNativeWeb() app files", () => {
  const builds = { registered: emptyBuild, unregistered: emptyBuild };
  const serviceWorker = path.join(
    ".sveltenative/web/.svelte-kit/output/client/service-worker.js",
  );

  beforeAll(async () => {
    const [registered, unregistered] = await Promise.all([
      buildOf("web", appFiles),
      buildOf("web", appFiles, {
        kit: "{ serviceWorker: { register: false } }",
      }),
    ]);
    Object.assign(builds, { registered, unregistered });
  }, 120_000);

  it("builds the app's service worker and registers it", () => {
    const { files, output } = builds.registered;
    expect(files).toContain(serviceWorker);
    expect(output).toContain("app-service-worker");
    expect(output).toContain("navigator.serviceWorker.register");
  });

  it("builds the service worker without registering it when kit.serviceWorker.register is false", () => {
    const { files, output } = builds.unregistered;
    expect(files).toContain(serviceWorker);
    expect(output).toContain("app-service-worker");
    expect(output).not.toContain("navigator.serviceWorker.register");
  });

  it("resolves $app modules in the app's code to Svelte Native's router", () => {
    expect(builds.registered.output).toContain("app-pop-to-root");
  });

  it("uses the app's src/error.html as SvelteKit's error page", () => {
    expect(builds.registered.output).toContain("app-error-page");
  });

  it("lets client code import the app's lib/server and *.server.* files, as native does", () => {
    const { diagnostics, output } = builds.registered;
    expect(diagnostics).toEqual([]);
    expect(output).toContain("app-lib-server");
    expect(output).toContain("app-server-module");
  });
});

const nestedApp = {
  "src/App.svelte": '<p class="tracking-widest sepia">App</p>\n',
  "src/routes/+page.svelte": "<p>Home</p>\n",
  "src/routes/settings/+page.svelte": "<p>Settings</p>\n",
  "static/robots.txt": "User-agent: *\n",
};

describe("svelteNativeWeb() run from a parent folder", () => {
  const builds = { config: emptyBuild, root: emptyBuild };
  const folder = path.join("apps", "x");

  beforeAll(async () => {
    const [config, root] = await Promise.all([
      buildOf("web", nestedApp, {
        folder,
        args: ["--config", path.join(folder, "vite.config.js")],
      }),
      buildOf("web", nestedApp, { folder, args: [folder] }),
    ]);
    Object.assign(builds, { config, root });
  }, 120_000);

  it.each([
    ["the --config file's folder", "config"],
    ["the root that Vite is given", "root"],
  ] as const)("resolves the app at %s", (_name, option) => {
    const { diagnostics, files, output } = builds[option];
    expect(output).toContain("<p>Settings</p>");
    expect(files).toContain(
      path.join(".sveltenative/web/.svelte-kit/output/client/robots.txt"),
    );
    expect(output).toContain("tracking-widest");
    expect(diagnostics).toContainEqual({
      level: "warn",
      message: expect.stringContaining('"sepia"') as string,
    });
  });
});

const serverFiles = ["+page.server.ts", "+layout.server.ts", "+server.ts"];

function routed(diagnostics: Array<Diagnostic>): Array<Diagnostic> {
  return diagnostics.map(({ level, message }) => ({
    level,
    message: message.slice(message.indexOf("src/routes/")),
  }));
}

describe("svelteNativeWeb() server files", () => {
  const builds = new Map<string, Array<Array<Diagnostic>>>();

  beforeAll(async () => {
    await Promise.all(
      serverFiles.map(async (name) => {
        const files = {
          "src/App.svelte": "<p>App</p>\n",
          "src/routes/+page.svelte": "<p>Home</p>\n",
          [`src/routes/${name}`]: "export function load() {\n  return {};\n}\n",
        };
        const builtFor = await Promise.all([
          diagnosticsOf("native", files),
          diagnosticsOf("web", files),
        ]);
        builds.set(
          name,
          builtFor.map((diagnostics) => routed(diagnostics)),
        );
      }),
    );
  }, 120_000);

  it.each(serverFiles)("rejects %s as the native build does", (name) => {
    const [native, web] = builds.get(name) ?? [];
    expect(native).toEqual([
      {
        level: "error",
        message: `src/routes/${name} can't run, because a Svelte Native app has no server. Load data in +page.ts or +layout.ts, and call your own API with fetch.`,
      },
    ]);
    expect(web).toEqual(native);
  });
});

const imported =
  '<script>\n  import { platform } from "@sveltenative/core/platform";\n</script>\n';

const unguarded = {
  "src/App.svelte": `${imported}<ios:glass-effect><p>Glass</p></ios:glass-effect>\n`,
};

function lucidePaths(name: string): Array<string> {
  const resolved = lucide().resolve(name);
  if (resolved?.kind !== "vector") throw new Error(`No lucide:${name}`);
  return resolved.icon.shapes.map((shape) => shape.d);
}

describe("svelteNativeWeb() icons", () => {
  const builds = {
    used: { diagnostics: new Array<Diagnostic>(), output: "" },
    unknown: new Array<Diagnostic>(),
  };

  beforeAll(async () => {
    const [used, unknown] = await Promise.all([
      buildOf("web", {
        "src/App.svelte": [
          "<script>",
          '  const place = "map";',
          '  const unit = "lucide:hash";',
          "</script>",
          "",
          '<sn-icon name="lucide:heart" />',
          '<sn-label title="Mail" icon="sf:envelope.fill" />',
          "<p>{place} {unit}</p>",
          "",
        ].join("\n"),
      }),
      buildOf("web", {
        "src/App.svelte":
          '<p>Settings</p>\n<sn-icon name="sf:gearshape.2" />\n',
      }),
    ]);
    Object.assign(builds, { used, unknown: unknown.diagnostics });
  }, 120_000);

  it("ships only the icons that icon attributes name", () => {
    const { diagnostics, output } = builds.used;
    expect(diagnostics).toEqual([]);
    const shipped = new Set(
      Array.from(
        output.matchAll(/"([^"]+)":\{"?viewBox"?:/g),
        ([, name = ""]) => name,
      ),
    );
    expect([...shipped].toSorted(byName)).toEqual([
      "lucide:heart",
      "sf:envelope.fill",
    ]);
    for (const d of [...lucidePaths("heart"), ...lucidePaths("mail")])
      expect(output).toContain(d);
    for (const d of [...lucidePaths("map"), ...lucidePaths("hash")])
      expect(output).not.toContain(d);
  });

  it("fails the build on an sf: name without a web icon, naming the icon and the file", () => {
    expect(
      builds.unknown.map((diagnostic) => diagnostic.message).join("\n"),
    ).toContain(
      'Icon "sf:gearshape.2" doesn\'t resolve on web (src/App.svelte:2)',
    );
  });
});

describe("svelteNativeWeb() platform", () => {
  const builds = {
    web: { diagnostics: new Array<Diagnostic>(), output: "" },
    unguarded: new Array<Diagnostic>(),
    android: new Array<Diagnostic>(),
  };

  beforeAll(async () => {
    const [web, unguardedWeb, android] = await Promise.all([
      buildOf("web", {
        "src/App.svelte": [
          "<script>",
          '  import { platform } from "@sveltenative/core/platform";',
          '  import Greeting from "./Greeting.svelte";',
          '  import { label } from "./label.ts";',
          "</script>",
          '{#if platform === "ios"}',
          "  <ios:glass-effect><p>Only on iPhone</p></ios:glass-effect>",
          "{:else}",
          "  <p>Everywhere else</p>",
          "{/if}",
          "<p>{label}</p>",
          "<Greeting />",
          "",
        ].join("\n"),
        "src/label.ts":
          'import { platform } from "@sveltenative/core/platform";\n\nexport const label = platform === "web" ? "Web label" : "Other label";\n',
        "src/Greeting.svelte": "<p>Shared greeting</p>\n",
        "src/Greeting.web.svelte": "<p>Web greeting</p>\n",
      }),
      buildOf("web", unguarded),
      buildOf("native", unguarded, { platform: "android" }),
    ]);
    Object.assign(builds, {
      web,
      unguarded: unguardedWeb.diagnostics,
      android: android.diagnostics,
    });
  }, 120_000);

  it("sets platform to web and drops the other platforms' branches", () => {
    const { diagnostics, output } = builds.web;
    expect(diagnostics).toEqual([]);
    expect(output).toContain("Web label");
    expect(output).not.toContain("Other label");
    expect(output).toContain("Everywhere else");
    expect(output).not.toContain("Only on iPhone");
    expect(output).not.toContain("ios:glass-effect");
  });

  it("picks the file named for the web", () => {
    expect(builds.web.output).toContain("Web greeting");
    expect(builds.web.output).not.toContain("Shared greeting");
  });

  it("fails an unguarded ios: element with the Android build's error", () => {
    const message = (diagnostics: Array<Diagnostic>, build: string): string => {
      expect(diagnostics.map(({ level }) => level)).toEqual(["error"]);
      const found = /src\/App\.svelte:4:2: .*/.exec(
        diagnostics[0]?.message ?? "",
      );
      return found?.[0].replace(build, "BUILD") ?? "";
    };
    const web = message(builds.unguarded, "a web build");
    expect(web).toContain("<ios:glass-effect> is for iOS only, so BUILD");
    expect(web).toEqual(message(builds.android, "an Android build"));
  });
});

describe("the web preprocess for HTML controls", () => {
  it("gives a switch the switch role and drops one that is off or not on a checkbox", async () => {
    expect(
      await transform(
        '<input type="checkbox" switch /><input type="checkbox" switch="false" /><input type="radio" switch /><input type="checkbox" switch role="checkbox" />',
      ),
    ).toBe(
      '<input type="checkbox" switch role="switch" /><input type="checkbox"  /><input type="radio"  /><input type="checkbox" switch role="checkbox" />',
    );
  });

  it("sets a dynamic switch and its role at run time", async () => {
    const code = await transform(
      '<script lang="ts">\n  let { on, type }: { on: unknown; type: string } = $props();\n</script>\n<input {type} switch={on} />',
    );
    expect(code).toContain(
      "<input {type} switch={SvelteNative_controls.on((on), (type))} role={SvelteNative_controls.switchRole((on), (type))} />",
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    expect(await renderOf(code, { on: true, type: "checkbox" })).toBe(
      '<input type="checkbox" switch="" role="switch"/>',
    );
    for (const props of [
      { on: false, type: "checkbox" },
      { on: "false", type: "checkbox" },
      { on: true, type: "radio" },
    ])
      expect(await renderOf(code, props)).toBe(`<input type="${props.type}"/>`);
  });

  it("attaches number formats, select variants, and forms, and keeps them out of the server's HTML", async () => {
    const code = await transform(
      '<script lang="ts">\n  let share = $state(0.25);\n  let sort = $state("a");\n  let many = $state<Array<string>>([]);\n  let { locked }: { locked: boolean } = $props();\n</script>\n<form><input type="number" format={{ style: "percent" }} bind:value={share} /><select variant="segmented" bind:value={sort}><option>a</option></select><select multiple bind:value={many}></select><fieldset disabled={locked}><legend>L</legend></fieldset></form>',
    );
    expect(code).toContain("<form {@attach SvelteNative_controls.form}>");
    expect(code).toContain(
      '<input type="number" {@attach SvelteNative_controls.number(() => ({ style: "percent" }))} bind:value={share} />',
    );
    expect(code).toContain(
      '<select {@attach SvelteNative_controls.select(() => "segmented", () => (sort))} bind:value={sort}>',
    );
    expect(code).toContain(
      "<select {@attach SvelteNative_controls.select(() => undefined, () => (many))} multiple bind:value={many}>",
    );
    expect(code).toContain(
      "<fieldset {@attach SvelteNative_modifiers.disabledWithin((locked))} disabled={locked}>",
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    const html = await renderOf(code, { locked: true });
    expect(html).toContain('<input type="number" value="0.25"/>');
    expect(html).toContain('<fieldset disabled=""><legend>');
    expect(html).not.toMatch(/format|variant|aria-disabled/);
  });

  it("lowers an image's fit into its style", async () => {
    expect(
      await transform(
        '<img src="a.png" fit="fill" alt="" /><img src="a.png" fit="cover; background: red" alt="" />',
      ),
    ).toBe(
      '<img src="a.png" style="object-fit: cover" alt="" /><img src="a.png"  alt="" />',
    );
    const code = await transform(
      '<script lang="ts">\n  let { src, fit }: { src: string; fit: string } = $props();\n</script>\n<img {src} {fit} alt="" />',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
    expect(await renderOf(code, { src: "a.png", fit: "stretch" })).toBe(
      '<img src="a.png" style="object-fit: fill" alt=""/>',
    );
    expect(await renderOf(code, { src: "a.png", fit: "toString" })).toBe(
      '<img src="a.png" alt=""/>',
    );
  });
});

describe("img fit styles", () => {
  it("maps each fit to the way iOS scales the image", () => {
    expect(cssOf({ fit: { fit: "fit", src: "a" } })).toBe(
      "object-fit: contain",
    );
    expect(cssOf({ fit: { fit: "fill", src: "a" } })).toBe("object-fit: cover");
    expect(cssOf({ fit: { fit: "stretch", src: "a" } })).toBe(
      "object-fit: fill",
    );
    expect(cssOf({ fit: { fit: "tile", src: "a.png" } })).toBe(
      'object-fit: none; object-position: 0 0; background-image: url("a.png"); background-repeat: repeat; background-position: 0 0; background-origin: content-box',
    );
  });

  it("ignores an unknown fit and keeps a tile's source inside its URL", () => {
    for (const fit of ["cover; background: red", "toString", "__proto__", 1])
      expect(cssOf({ fit: { fit, src: "a" } })).toBe("");
    expect(cssOf({ fit: { fit: "tile", src: " " } })).toBe("");
    expect(cssOf({ fit: { fit: "tile", src: 7 } })).toBe("");
    expect(
      cssOf({ fit: { fit: "tile", src: 'a") ; background: red; x("\n\\' } }),
    ).toContain(
      String.raw`background-image: url("a\22 ) ; background: red; x(\22 \a \5c ");`,
    );
  });
});

describe("number formats", () => {
  it("reads the format like the native NumberField", () => {
    expect(numberOptions({ style: "currency", currency: "USD" })).toEqual({
      style: "currency",
      currency: "USD",
    });
    expect(numberOptions({ style: "percent" })).toEqual({
      style: "percent",
      maximumFractionDigits: 6,
    });
    expect(
      numberOptions({ minimumFractionDigits: 30, maximumFractionDigits: 2 }),
    ).toEqual({ minimumFractionDigits: 20, maximumFractionDigits: 20 });
    expect(
      numberOptions({ minimumFractionDigits: -1, maximumFractionDigits: 2 }),
    ).toEqual({ minimumFractionDigits: 0, maximumFractionDigits: 2 });
  });

  it("ignores a format that isn't an object and a currency that isn't a code", () => {
    for (const format of ["currency", null, 4, ["percent"]])
      expect(numberOptions(format)).toBeNull();
    expect(numberOptions({ style: "currency", currency: "<b>" })).toEqual({
      maximumFractionDigits: 6,
    });
    expect(numberOptions({ style: "currency" })).toEqual({
      maximumFractionDigits: 6,
    });
  });

  it("shows and parses numbers with the locale's separators", () => {
    const german = new NumberText(
      numberOptions({ maximumFractionDigits: 2 }) ?? {},
      "de-DE",
    );
    expect(german.string(1234.5)).toBe("1.234,5");
    expect(german.commit("1.234,5")).toEqual({ kind: "value", value: 1234.5 });
    expect(german.commit("-12,75")).toEqual({ kind: "value", value: -12.75 });
    expect(german.commit("1,234.5")).toEqual({ kind: "rejected" });
    const american = new NumberText(
      numberOptions({ maximumFractionDigits: 2 }) ?? {},
      "en-US",
    );
    expect(american.commit("1,234.5")).toEqual({
      kind: "value",
      value: 1234.5,
    });
    const arabic = new NumberText(numberOptions({}) ?? {}, "ar-EG");
    expect(arabic.commit(arabic.string(12.5))).toEqual({
      kind: "value",
      value: 12.5,
    });
  });

  it("strips the currency and percent signs and rejects other letters", () => {
    const dollars = new NumberText(
      numberOptions({ style: "currency", currency: "USD" }) ?? {},
      "en-US",
    );
    expect(dollars.string(-3)).toBe("-$3.00");
    expect(dollars.commit("-$3.00")).toEqual({ kind: "value", value: -3 });
    expect(dollars.commit("USD 4")).toEqual({ kind: "value", value: 4 });
    expect(dollars.commit("  ")).toEqual({ kind: "cleared" });
    for (const text of ["1e5", "12abc", "$", "1.2.3", "4-", "Infinity"])
      expect(dollars.commit(text), text).toEqual({ kind: "rejected" });
    const percent = new NumberText(
      numberOptions({ style: "percent" }) ?? {},
      "en-US",
    );
    expect(percent.commit("40%")).toEqual({ kind: "value", value: 0.4 });
    expect(percent.commit("15")).toEqual({ kind: "value", value: 0.15 });
  });
});

const imageTable: ImageTable = {
  images: new Map([
    [
      "asset:Logo",
      [["/app/ios/App/Assets.xcassets/Logo.imageset/logo@2x.png", 2]],
    ],
    ["photos/mono.png", [["/app/ios/App/Resources/photos/mono.png", 1]]],
  ]),
  undrawable: new Map([["asset:Doc", "pdf"]]),
  catalogs: ["ios/App/Assets.xcassets"],
};
const imagePreprocessor = svelteNativeWebPreprocess({
  images: () => imageTable,
});

async function transformImages(content: string): Promise<string | undefined> {
  const processed = await imagePreprocessor.markup?.({
    content,
    filename: "Test.svelte",
  });
  return processed?.code;
}

const hostileAssets = [
  "asset:../Logo",
  "asset:..%2fLogo",
  "asset:Logo.imageset/logo@2x.png",
  "asset:/etc/passwd",
  "asset:javascript:alert(1)",
  "asset:data:image/png;base64,AAAA",
  "asset:__proto__",
  "asset:constructor",
  "asset:toString",
];
const outsideSources = [
  "https://example.com/a.png",
  "data:image/png;base64,AAAA",
  "javascript:alert(1)",
  "teapot.png",
  "../photos/mono.png",
  "..%2fphotos%2fmono.png",
  "/photos/mono.png",
  "Resources/photos/mono.png",
  "",
];

describe("the web preprocess for img sources", () => {
  it("looks up asset names, bundled paths, and dynamic sources in the image table", async () => {
    const code = await transformImages(
      '<script lang="ts">\n  let { name }: { name: string } = $props();\n</script>\n<img src="asset:Logo" alt="" />\n<img src="photos/mono.png" alt="" />\n<img src={name} alt="" />\n<sn-label title="Logo" src="asset:Logo" />\n',
    );
    expect(code).toContain(
      '<img src={SvelteNative_images.src("asset:Logo")} srcset={SvelteNative_images.srcset("asset:Logo")} data-sn-missing={SvelteNative_images.missing("asset:Logo")} alt="" />',
    );
    expect(code).toContain('src={SvelteNative_images.src("photos/mono.png")}');
    expect(code).toContain("src={SvelteNative_images.src((name))}");
    expect(code).toContain(
      "data-sn-missing={SvelteNative_images.missing((name))}",
    );
    expect(code).toContain(
      '<SvelteNative_SnLabel title="Logo" src="asset:Logo" />',
    );
    for (const generate of ["server", "client"] as const)
      expect(() => compile(code ?? "", { generate })).not.toThrow();
  });

  it("leaves URLs and paths outside the bundle as the markup wrote them", async () => {
    const markup = outsideSources
      .map((src) => `<img src="${src}" alt="" />`)
      .join("\n");
    expect(await transformImages(markup)).toBeUndefined();
  });

  it("tiles an image from the table through its URL", async () => {
    expect(
      await transformImages('<img src="asset:Logo" fit="tile" alt="" />'),
    ).toContain('src: SvelteNative_images.url("asset:Logo")');
  });

  it("fails on a missing or hostile asset name, naming it and the file", async () => {
    for (const name of ["asset:Missing", ...hostileAssets])
      await expect(
        transformImages(`<p>One</p>\n<img src="${name}" alt="" />`),
      ).rejects.toThrow(
        `Test.svelte:2:6: ${JSON.stringify(name)} isn't an image set in ios/App/Assets.xcassets.`,
      );
    await expect(
      transformImages('<sn-label title="Mail" src="asset:Missing" />'),
    ).rejects.toThrow('Test.svelte:1:24: "asset:Missing" isn\'t an image set');
    await expect(
      transformImages('<img src="asset:Doc" alt="" />'),
    ).rejects.toThrow(
      '"asset:Doc" has only pdf images, which browsers can\'t draw.',
    );
    const long = `asset:${"a".repeat(100_000)}`;
    let failure = "";
    try {
      await transformImages(`<img src="${long}" alt="" />`);
    } catch (error) {
      failure = String(error);
    }
    expect(failure).toContain(`"asset:${"a".repeat(74)}…" isn't an image set`);
    expect(failure.length).toBeLessThan(400);
  });

  it("finds no image without an asset catalog", async () => {
    await expect(transform('<img src="asset:Logo" alt="" />')).rejects.toThrow(
      "the web build found no asset catalog under ios/",
    );
  });
});

describe("img sources on the web", () => {
  it("resolves asset names and bundled paths from the build's image table", () => {
    expect(images.src("asset:Logo")).toBeUndefined();
    expect(images.srcset("asset:Logo")).toBe(
      "/assets/logo@2x.png 2x, /assets/logo@3x.png 3x",
    );
    expect(images.url("asset:Logo")).toBe("/assets/logo@2x.png");
    expect(images.missing("asset:Logo")).toBeUndefined();
    expect(images.src("photos/mono.png")).toBe("/assets/mono.png");
    expect(images.srcset("photos/mono.png")).toBeUndefined();
  });

  it("leaves URLs and paths outside the bundle as they are", () => {
    for (const src of outsideSources) {
      expect(images.src(src)).toBe(src);
      expect(images.url(src)).toBe(src);
      expect(images.srcset(src)).toBeUndefined();
      expect(images.missing(src)).toBeUndefined();
    }
    expect(images.src(undefined)).toBeUndefined();
    expect(images.src(null)).toBeNull();
  });

  it("draws nothing for an unknown or hostile asset name and logs it while developing", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const long = `asset:${"Logo".repeat(25_000)}`;
    for (const name of ["asset:Missing", ...hostileAssets, long]) {
      expect(images.src(name)).toBeUndefined();
      expect(images.url(name)).toBeUndefined();
      expect(images.srcset(name)).toBeUndefined();
      expect(images.missing(name)).toBe(true);
    }
    expect(logged).toHaveBeenCalledWith(
      'img: "asset:..%2fLogo" isn\'t an image set in the asset catalog, so it draws nothing.',
    );
    for (const [message] of logged.mock.calls)
      expect(String(message).length).toBeLessThan(200);
    logged.mockRestore();
  });
});

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
}

function imageSet(images: Array<Record<string, unknown>>): string {
  return JSON.stringify({ images, info: { version: 1 } });
}

const catalog = "ios/App/Assets.xcassets";

describe("the web image table", () => {
  it("reads the asset catalog and the bundle the way iOS picks their images", () => {
    const scratch = path.join(repository, "build");
    mkdirSync(scratch, { recursive: true });
    const app = mkdtempSync(path.join(scratch, "images-"));
    try {
      writeFiles(app, {
        [`${catalog}/Contents.json`]: "{}",
        [`${catalog}/Logo.imageset/Contents.json`]: imageSet([
          { idiom: "universal", scale: "1x" },
          { filename: "logo@3x.png", idiom: "universal", scale: "3x" },
          { filename: "logo@2x.png", idiom: "universal", scale: "2x" },
          {
            filename: "logo-dark@2x.png",
            idiom: "universal",
            scale: "2x",
            appearances: [{ appearance: "luminosity", value: "dark" }],
          },
          { filename: "logo-ipad@2x.png", idiom: "ipad", scale: "2x" },
        ]),
        [`${catalog}/Phone.imageset/Contents.json`]: imageSet([
          { filename: "phone-ipad.png", idiom: "ipad", scale: "1x" },
          { filename: "phone@2x.png", idiom: "iphone", scale: "2x" },
        ]),
        [`${catalog}/Icons/Contents.json`]: JSON.stringify({
          properties: { "provides-namespace": true },
        }),
        [`${catalog}/Icons/Badge.imageset/Contents.json`]: imageSet([
          { filename: "badge.svg", idiom: "universal" },
        ]),
        [`${catalog}/Group/Plain.imageset/Contents.json`]: imageSet([
          { filename: "plain.jpg", idiom: "universal", scale: "1x" },
        ]),
        [`${catalog}/Doc.imageset/Contents.json`]: imageSet([
          { filename: "doc.pdf", idiom: "universal" },
        ]),
        [`${catalog}/AppIcon.appiconset/Contents.json`]: imageSet([
          { filename: "icon.png", idiom: "universal", size: "1024x1024" },
        ]),
        [`${catalog}/Broken.imageset/Contents.json`]: "{",
        "ios/build/Other.xcassets/Built.imageset/Contents.json": imageSet([
          { filename: "built.png", idiom: "universal" },
        ]),
        "ios/App/Resources/photos/beach@3x.jpg": "",
        "ios/App/Resources/photo.png": "",
        "ios/App/Resources/raw.heic": "",
        "ios/App/Resources/notes.txt": "",
        "ios/App/Resources/.hidden/secret.png": "",
      });
      const set = (name: string): string => path.join(app, catalog, name);
      const table = readImages(app, { resources: ["ios/App/Resources"] });
      expect(table.catalogs).toEqual([catalog]);
      expect(new Set(table.images.keys())).toEqual(
        new Set([
          "asset:Icons/Badge",
          "asset:Logo",
          "asset:Phone",
          "asset:Plain",
          "photo.png",
          "photos/beach@3x.jpg",
        ]),
      );
      expect(table.images.get("asset:Logo")).toEqual([
        [set("Logo.imageset/logo@2x.png"), 2],
        [set("Logo.imageset/logo@3x.png"), 3],
      ]);
      expect(table.images.get("asset:Phone")).toEqual([
        [set("Phone.imageset/phone@2x.png"), 2],
      ]);
      expect(table.images.get("asset:Icons/Badge")).toEqual([
        [set("Icons/Badge.imageset/badge.svg"), 1],
      ]);
      expect(table.images.get("photos/beach@3x.jpg")).toEqual([
        [path.join(app, "ios/App/Resources/photos/beach@3x.jpg"), 3],
      ]);
      expect(Object.fromEntries(table.undrawable)).toEqual({
        "asset:Doc": "pdf",
      });
      expect(() => readImages(app, { resources: ["ios/App/Missing"] })).toThrow(
        "svelteNativeWeb(): images.resources names ios/App/Missing, which isn't a folder.",
      );
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });
});

const logoFile = (scale: string): string => `logo-${scale}-${"x".repeat(5000)}`;
const catalogFiles = {
  [`${catalog}/Contents.json`]: "{}",
  [`${catalog}/Logo.imageset/Contents.json`]: imageSet([
    { idiom: "universal", scale: "1x" },
    { filename: "logo@2x.png", idiom: "universal", scale: "2x" },
    { filename: "logo@3x.png", idiom: "universal", scale: "3x" },
  ]),
  [`${catalog}/Logo.imageset/logo@2x.png`]: logoFile("2x"),
  [`${catalog}/Logo.imageset/logo@3x.png`]: logoFile("3x"),
  [`${catalog}/Spare.imageset/Contents.json`]: imageSet([
    { filename: "spare.png", idiom: "universal", scale: "1x" },
  ]),
  [`${catalog}/Spare.imageset/spare.png`]: logoFile("spare"),
  "ios/App/Resources/photos/mono.png": logoFile("mono"),
};

describe("svelteNativeWeb() images", () => {
  const builds = { resolved: emptyBuild, missing: emptyBuild };
  const assets =
    ".sveltenative/web/.svelte-kit/output/client/_app/immutable/assets";

  beforeAll(async () => {
    const [resolved, missing] = await Promise.all([
      buildOf(
        "web",
        {
          ...catalogFiles,
          "src/App.svelte": [
            '<script lang="ts">',
            '  let name = $state("Spare");',
            "</script>",
            "",
            '<img src="asset:Logo" alt="Logo" />',
            '<img src="photos/mono.png" alt="" />',
            '<img src={"asset:" + name} alt="" />',
            '<button type="button" onclick={() => (name = "Logo")}>Swap</button>',
            "",
          ].join("\n"),
        },
        { web: '{ images: { resources: ["ios/App/Resources"] } }' },
      ),
      buildOf("web", {
        ...catalogFiles,
        "src/App.svelte": '<p>One</p>\n<img src="asset:Logoo" alt="" />\n',
      }),
    ]);
    Object.assign(builds, { resolved, missing });
  }, 120_000);

  it("ships the asset catalog's and the bundle's images byte for byte", () => {
    const { diagnostics, files, output } = builds.resolved;
    expect(diagnostics).toEqual([]);
    for (const name of ["logo@2x", "logo@3x", "spare", "mono"])
      expect(files).toContainEqual(
        expect.stringMatching(
          new RegExp(
            String.raw`^${assets.replaceAll(".", String.raw`\.`)}/${name}\.[\w-]+\.png$`,
          ),
        ),
      );
    for (const scale of ["2x", "3x", "spare", "mono"])
      expect(output).toContain(logoFile(scale));
  });

  it("puts every image in the table that a src computed at run time reads", () => {
    const { output } = builds.resolved;
    for (const key of ["asset:Logo", "asset:Spare", "photos/mono.png"])
      expect(output).toContain(`"${key}"`);
    expect(output).not.toContain("Assets.xcassets");
  });

  it("fails the build on a missing asset, naming it and the file", () => {
    const messages = builds.missing.diagnostics
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain(
      'App.svelte:2:6: "asset:Logoo" isn\'t an image set in ios/App/Assets.xcassets.',
    );
  });
});
