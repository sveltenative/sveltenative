import { originalPositionFor, TraceMap } from "@jridgewell/trace-mapping";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rewriteMarkup } from "../src/preprocess.ts";
import { buildClassTable } from "../src/tailwind/build.ts";
import { TAG_OF } from "../src/tailwind/layout-encoding.ts";
import {
  explainMarkup,
  globalSubjects,
  lowerMarkup,
} from "../src/tailwind/lower.ts";
import { fixtures } from "./layout/fixtures.ts";
import { OUTPUT, resolveFixtures } from "./layout/harness.ts";

describe("layout differential fixtures", () => {
  it("match the fixtures and the class table they were measured with", async () => {
    const committed = JSON.parse(readFileSync(OUTPUT, "utf8")) as {
      fixtures: Array<{ frames?: unknown; inks?: unknown }>;
    };
    const current = await resolveFixtures(fixtures);
    expect(
      committed.fixtures.map(
        ({ frames: _frames, inks: _inks, ...rest }) => rest,
      ),
    ).toEqual(structuredClone(current));
  });

  it("lower the stylesheet and style string twins to the tree and frames of their Tailwind fixture", async () => {
    const committed = JSON.parse(readFileSync(OUTPUT, "utf8")) as {
      fixtures: Array<{ name: string; frames?: unknown }>;
    };
    const frames = new Map(
      committed.fixtures.map(({ name, frames }) => [name, frames]),
    );
    const current = await resolveFixtures(fixtures);
    const roots = new Map(current.map(({ name, root }) => [name, root]));
    const twins = current.filter(({ twin }) => twin != null);
    expect(twins).toHaveLength(4);
    for (const { name, twin = "", root } of twins) {
      expect(root).toEqual(roots.get(twin));
      expect(frames.get(name)).toEqual(frames.get(twin));
    }
  });
});

describe("lowering", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-lowering-"));
  const column =
    '<div class="flex flex-col gap-2 p-4 bg-red-500">\n  <div class="h-5"></div>\n  {#each items as item}<div class="h-5 w-10"></div>{/each}\n</div>';
  const layered =
    '<div class="relative flex flex-col gap-2 p-4"><div class="absolute inset-0 -z-10 bg-blue-500"></div><div class="h-5"></div><div class="absolute -top-1 -right-1 size-2"></div></div>';
  const lowered: Array<[string, string]> = [
    [
      '<div class="flex flex-col items-start gap-1 w-fit"><p>a</p><button>b</button></div>',
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="fit" class="w-fit"><p>a</p><button>b</button></sn:column>',
    ],
    [
      '<div class="flex flex-col items-center gap-2"><p>a</p>{#if shown}<p class="px-2">b</p>{/if}</div>',
      '<sn:column loweredfrom="div" spacing={8} alignment="center" boxitems="fit"><p>a</p>{#if shown}<p class="px-2">b</p>{/if}</sn:column>',
    ],
    [
      '<div class="flex flex-col justify-center gap-2"><div class="h-5 w-1/2"></div></div>',
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch" boxjustify="center"><div class="h-5 w-1/2"></div></sn:column>',
    ],
    [
      '<div class="flex items-center gap-2"><sn-icon name="sf:book" /><p>a</p>{#each items as item}<p>{item}</p>{/each}</div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit"><sn-icon name="sf:book" /><p>a</p>{#each items as item}<p>{item}</p>{/each}</sn:row>',
    ],
    [
      '<div class="flex items-end gap-2 w-full"><p>a</p><div class="flex-1"></div><div class="h-4 w-4 shrink-0"></div></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="bottom" boxitems="fit" class="w-full"><p>a</p><div class="flex-1"></div><div class="h-4 w-4 shrink-0"></div></sn:row>',
    ],
    [
      '<div class="flex items-start justify-between gap-4 w-fit"><sn-icon name="sf:star" /><p class="grow basis-8">a</p></div>',
      '<sn:row loweredfrom="div" spacing={16} alignment="top" boxitems="fit" boxjustify="between" class="w-fit"><sn-icon name="sf:star" /><p class="grow basis-8">a</p></sn:row>',
    ],
    [
      '<div class="flex flex-col items-start gap-1 w-fit p-2"><h2>a</h2>{#each items as item}<div class="flex flex-col items-center gap-1 w-fit"><p>{item}</p><div class="flex items-center gap-2 w-fit"><sn-icon name="sf:book" /><p>b</p></div></div>{/each}</div>',
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="native" class="w-fit p-2"><h2>a</h2>{#each items as item}<sn:column loweredfrom="div" spacing={4} alignment="center" boxitems="native"><p>{item}</p><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native"><sn-icon name="sf:book" /><p>b</p></sn:row></sn:column>{/each}</sn:column>',
    ],
    [
      '<div class="flex items-center gap-2 w-fit"><p>a</p><p>b</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-fit"><p>a</p><p>b</p></sn:row>',
    ],
    [
      '<div class="h-20 rounded-2xl bg-teal-500" ios:container-relative-frame={{ fraction: 0.8 }}></div>',
      '<sn:shape loweredfrom="div" class="h-20 rounded-2xl bg-teal-500" ios:container-relative-frame={{ fraction: 0.8 }}></sn:shape>',
    ],
    [
      '<div class="size-10 shrink-0 rounded-full bg-teal-500"></div>',
      '<sn:shape loweredfrom="div" class="size-10 shrink-0 rounded-full bg-teal-500"></sn:shape>',
    ],
    [
      '<div class="aspect-square w-10 rounded-lg" background={tone}></div>',
      '<sn:shape loweredfrom="div" class="aspect-square w-10 rounded-lg" background={tone}></sn:shape>',
    ],
    [
      '<div class="h-24 w-40 rounded-2xl border-2 border-gray-300" aria-label="Card"></div>',
      '<sn:shape loweredfrom="div" class="h-24 w-40 rounded-2xl border-2 border-gray-300" aria-label="Card"></sn:shape>',
    ],
    [
      '<div class="flex items-center gap-2 w-fit"><div class="size-2 rounded-full bg-green-500"></div><p>a</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-fit"><sn:shape loweredfrom="div" class="size-2 rounded-full bg-green-500"></sn:shape><p>a</p></sn:row>',
    ],
    [
      '<sn-list>{#each rows as row (row.id)}<div class="flex items-center gap-2 w-full"><p>{row.label}</p><div class="flex-1"></div><label><input type="checkbox" checked={row.done} /></label></div>{/each}</sn-list>',
      '<sn-list>{#each rows as row (row.id)}<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native"><p>{row.label}</p><div class="flex-1"></div><label><input type="checkbox" checked={row.done} /></label></sn:row>{/each}</sn-list>',
    ],
    [
      '<sn-section><div class="flex items-center gap-2 w-full p-1"><p>a</p><div class="flex-1"></div><p>b</p></div></sn-section>',
      '<sn-section><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="p-1"><p>a</p><div class="flex-1"></div><p>b</p></sn:row></sn-section>',
    ],
    [
      '<div class="p-2"><div class="flex items-center gap-2 w-full"><sn-icon name="sf:star" /><p>a</p><div class="flex-1"></div><label><input type="checkbox" bind:checked={on} /></label></div></div>',
      '<div class="p-2"><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><sn-icon name="sf:star" /><p>a</p><div class="flex-1"></div><label><input type="checkbox" bind:checked={on} /></label></sn:row></div>',
    ],
    [
      '<sn-list>{#snippet row()}<div class="flex items-center gap-2 w-full"><p>a</p><div class="flex-1"></div></div>{/snippet}</sn-list>',
      '<sn-list>{#snippet row()}<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>a</p><div class="flex-1"></div></sn:row>{/snippet}</sn-list>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>a</p>{#if on}<div class="flex-1"></div>{/if}</div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>a</p>{#if on}<div class="flex-1"></div>{/if}</sn:row>',
    ],
    [
      '<sn-list>{#each rows as row (row.id)}<div class="flex items-center gap-2 w-full"><p>{row.label}</p>{#if row.flagged}<div class="flex-1"></div>{/if}</div>{/each}</sn-list>',
      '<sn-list>{#each rows as row (row.id)}<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>{row.label}</p>{#if row.flagged}<div class="flex-1"></div>{/if}</sn:row>{/each}</sn-list>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>{label}</p><div class="flex-1"></div><p color="secondary">{value}</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>{label}</p><div class="flex-1"></div><p color="secondary">{value}</p></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>Total</p><div class="flex-1"></div><p class="font-semibold" testid="total-price">$42.00</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>Total</p><div class="flex-1"></div><p class="font-semibold" testid="total-price">$42.00</p></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full p-4" ios:content-shape="rectangle" onclick={() => taps++}><p>Tap anywhere in this row</p><div class="flex-1"></div><p>{taps}</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full p-4" ios:content-shape="rectangle" onclick={() => taps++}><p>Tap anywhere in this row</p><div class="flex-1"></div><p>{taps}</p></sn:row>',
    ],
    [
      '<div class="flex items-center gap-3 w-full px-4 py-3" radius={20} background="regularMaterial"><sn-icon name="sf:sparkles" font="title3" /><p font="headline">{title}</p><div class="flex-1"></div><button variant="plain" onclick={close}><sn-icon name="sf:xmark" font="footnote" /></button></div>',
      '<sn:row loweredfrom="div" spacing={12} alignment="center" boxitems="native" class="w-full px-4 py-3" radius={20} background="regularMaterial"><sn-icon name="sf:sparkles" font="title3" /><p font="headline">{title}</p><div class="flex-1"></div><button variant="plain" onclick={close}><sn-icon name="sf:xmark" font="footnote" /></button></sn:row>',
    ],
    [
      '<sn-list><div class="flex items-center gap-2 w-full"><sn-icon name="sf:star" /><p>a</p></div></sn-list>',
      '<sn-list><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><sn-icon name="sf:star" /><p>a</p></sn:row></sn-list>',
    ],
    [
      '<sn-list><div class="flex items-center gap-2 w-full"><p>a</p><p>b</p></div></sn-list>',
      '<sn-list><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>a</p><p>b</p></sn:row></sn-list>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><div class="flex-1"></div><p>a</p><p>b</p><div class="flex-1"></div></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><div class="flex-1"></div><p>a</p><p>b</p><div class="flex-1"></div></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>a</p><div class="grow"></div><p>b</p><div class="grow-2"></div></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-full"><p>a</p><div class="grow"></div><p>b</p><div class="grow-2"></div></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>a</p><div class="grow basis-4"></div></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-full"><p>a</p><div class="grow basis-4"></div></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><button onclick={go}>Scroll</button><div class="flex-1"></div><p>{memory}</p></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-full"><button onclick={go}>Scroll</button><div class="flex-1"></div><p>{memory}</p></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>a</p><div class="flex-1"></div><button class="p-2"><sn-icon name="sf:xmark" /></button></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-full"><p>a</p><div class="flex-1"></div><button class="p-2"><sn-icon name="sf:xmark" /></button></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-fit"><sn-icon name="sf:star" /><p>a</p><button><sn-icon name="sf:xmark" /></button></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-fit"><sn-icon name="sf:star" /><p>a</p><button><sn-icon name="sf:xmark" /></button></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-fit"><p>a</p><div class="flex-1"></div></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-fit"><p>a</p><div class="flex-1"></div></sn:row>',
    ],
    [
      '<div class="flex items-center gap-2 w-full"><p>a</p><div class="flex-1"></div><label>b<input type="checkbox" /></label></div>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit" class="w-full"><p>a</p><div class="flex-1"></div><label>b<input type="checkbox" /></label></sn:row>',
    ],
    [
      '<div class="flex flex-col items-start gap-1 w-fit"><p>a</p><div class="flex items-center gap-2 w-full"><p>b</p><div class="flex-1"></div></div></div>',
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="fit" class="w-fit"><p>a</p><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-full"><p>b</p><div class="flex-1"></div></sn:row></sn:column>',
    ],
  ];
  const unshaped = [
    '<div class="size-10"></div>',
    '<div class="h-2 w-full bg-gray-200"></div>',
    '<div class="h-10 bg-red-500"></div>',
    '<div class="size-10 bg-red-500 p-2"></div>',
    '<div class="size-10 grow bg-red-500"></div>',
    '<div class="size-10 bg-red-500" ios:ideal-width={40}></div>',
    '<div class="size-10 bg-red-500 absolute inset-0"></div>',
    '<div class="size-10 bg-red-500" onclick={go}></div>',
    '<div class="size-10 bg-red-500" width={40}></div>',
    '<div class="size-10 bg-red-500" style="opacity: 0.5"></div>',
    '<div class="size-10 bg-red-500" {...rest}></div>',
    "<div class={tone}></div>",
    '<div class="size-10 bg-red-500"><p>a</p></div>',
    '<p class="size-10 bg-red-500"></p>',
  ];
  const refused: Array<[string, string]> = [
    ['<div class="flex flex-col gap-2">text</div>', "text among the children"],
    [
      '<div class="flex flex-col gap-2">{label}</div>',
      "text among the children",
    ],
    [
      '<div class="flex flex-col gap-2">{@html label}</div>',
      "raw HTML among the children",
    ],
    [
      '<div class="flex flex-col gap-2">{@render row()}</div>',
      "a snippet among the children",
    ],
    [
      '<div class="flex flex-col gap-2"><Card /></div>',
      "a component among the children",
    ],
    [
      '<div class={classes}><div class="h-5"></div></div>',
      "a dynamic class, spread, or directive",
    ],
    [
      '<div class="flex flex-col gap-2 md:flex-row"><div class="h-5"></div></div>',
      "classes that don't resolve statically",
    ],
    [
      '<div class="grid gap-2"><div class="h-5"></div></div>',
      "not a flex container",
    ],
    [
      '<div class="flex flex-col-reverse gap-2"><div class="h-5"></div></div>',
      "a reversed direction",
    ],
    [
      '<div class="flex flex-wrap items-center gap-2"><div class="h-5"></div></div>',
      "a wrapping row",
    ],
    [
      '<div class="flex gap-2"><div class="h-5"></div></div>',
      "a row that stretches children",
    ],
    [
      '<div class="flex items-baseline gap-2"><p>a</p></div>',
      "baseline alignment",
    ],
    [
      '<div class="flex flex-col justify-between gap-2"><div class="h-5"></div></div>',
      "justify-content between in a column",
    ],
    [
      '<div class="flex flex-col gap-2 h-12"><div class="h-5"></div></div>',
      "a container with height",
    ],
    [
      '<div class="flex flex-col gap-2" padding><div class="h-5"></div></div>',
      "a padding attribute on the container",
    ],
    [
      '<div class="flex flex-col gap-2" ios:layout-priority={1}><div class="h-5"></div></div>',
      "a layoutpriority attribute on the container",
    ],
    [
      '<div class="flex flex-col gap-2"><div class="absolute inset-0"></div><div class="h-5"></div></div>',
      "absolute children without a relative container",
    ],
    [
      '<div class="relative flex flex-col gap-2 border-2"><div class="absolute inset-0"></div><div class="h-5"></div></div>',
      "a border around absolute children",
    ],
    [
      '<div class="relative flex flex-col gap-2"><div class="absolute top-0 h-2 w-2"></div><div class="h-5"></div></div>',
      "an absolute child that doesn't cover the container",
    ],
    [
      '<div class="flex flex-col gap-2"><p>a</p><div class="flex-1"></div></div>',
      "a flex-1 spacer in a column",
    ],
    [
      '<div class="flex flex-col gap-2"><p class="grow">a</p></div>',
      "a child with flex-grow in a column",
    ],
    [
      '<div class="flex items-center gap-2"><div class="h-5 w-1/2"></div></div>',
      "a child with this width",
    ],
    [
      '<div class="flex items-center gap-2"><p class="min-w-0">a</p></div>',
      "a child with min-width",
    ],
    [
      '<div class="flex items-center gap-2"><p class="hidden">a</p></div>',
      "a hidden child",
    ],
    [
      '<div class="flex items-center gap-2"><sn-icon name="sf:star" width={size} /></div>',
      "a width attribute on a child",
    ],
    [
      '<div class="flex items-center gap-2"><p class:active={on}>a</p></div>',
      "a child with a dynamic class or style",
    ],
    [
      '<div class="flex flex-col gap-2"><sn-toolbar></sn-toolbar></div>',
      "a sn-toolbar child",
    ],
  ];
  const SHARED =
    "a stylesheet rule shared with an element that doesn't lower the same way";
  const styleTwin =
    "display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: fit-content";
  const twins: Array<[string, string]> = [
    [
      '<div class="flex flex-col items-start gap-1 w-fit"><p>a</p><button>b</button></div>',
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="fit" class="w-fit"><p>a</p><button>b</button></sn:column>',
    ],
    [
      `<div style="${styleTwin}"><p>a</p><button>b</button></div>`,
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="fit" style="width: fit-content"><p>a</p><button>b</button></sn:column>',
    ],
    [
      `<div class="stack"><p>a</p><button>b</button></div>\n<style>\n  .stack { ${styleTwin}; }\n</style>`,
      '<sn:column loweredfrom="div" spacing={4} alignment="leading" boxitems="fit" class="stack"><p>a</p><button>b</button></sn:column>\n<style>\n  .stack { width: fit-content; }\n</style>',
    ],
  ];
  const styled: Array<[string, string]> = [
    [
      '<div class="row"><sn-icon name="sf:book" /><p>a</p></div>\n<style>\n  .row { display: flex; align-items: center; gap: 8px; }\n</style>',
      '<sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="fit"><sn-icon name="sf:book" /><p>a</p></sn:row>\n<style>\n  \n</style>',
    ],
    [
      '<div class="stack"><p>a</p></div>\n<style>\n  .stack { display: flex; flex-direction: column; gap: 8px; }\n  .stack p { color: red; }\n</style>',
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch" class="stack"><p>a</p></sn:column>\n<style>\n  \n  .stack p { color: red; }\n</style>',
    ],
    [
      '<div class="flex flex-col gap-2" style="padding: 16px"><p style="padding: 4px">a</p></div>',
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch" style="padding: 16px"><p style="padding: 4px">a</p></sn:column>',
    ],
    [
      '<div class="a b"><p>a</p></div><div class="a"><p>b</p></div>\n<style>\n  .a { display: flex; flex-direction: column; }\n  .a.b { gap: 8px; }\n</style>',
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch"><p>a</p></sn:column><sn:column loweredfrom="div" spacing={0} alignment="leading" boxitems="stretch"><p>b</p></sn:column>\n<style>\n  \n  \n</style>',
    ],
  ];
  const styledRefusals: Array<[string, string]> = [
    [
      '<div style="display: flex; gap: {gap}px"><p>a</p></div>',
      "a dynamic style",
    ],
    ["<div style={css}><p>a</p></div>", "a dynamic style"],
    [
      '<div class="flex flex-col gap-2" style:padding="4px"><p>a</p></div>',
      "a style: directive",
    ],
    [
      '<div class="stack"><p>a</p></div><style>.list .stack { display: flex; flex-direction: column; }</style>',
      "a stylesheet rule the build can't resolve selects it",
    ],
    [
      '<div class="stack"><p>a</p></div><style>.stack { display: flex; flex-direction: column; } .stack:hover { gap: 4px; }</style>',
      "a stylesheet rule the build can't resolve selects it",
    ],
    [
      '<div class="stack"><p>a</p></div><style>.stack { display: flex; flex-direction: column; } @media (min-width: 400px) { .stack { flex-direction: row; } }</style>',
      "a stylesheet rule the build can't resolve selects it",
    ],
    [
      '<div class="stack"><p>a</p></div><style>div.stack { display: flex; flex-direction: column; }</style>',
      "a stylesheet rule selects it by tag",
    ],
    [
      '<div class="flex flex-col gap-2"><p>a</p></div><style>div > p { color: red; }</style>',
      "a stylesheet rule selects it by tag",
    ],
    [
      '<div class="stack"><p>a</p></div><div class="stack">text</div><style>.stack { display: flex; flex-direction: column; gap: 8px; }</style>',
      SHARED,
    ],
    [
      '<div class="stack"><p>a</p></div><p class={tone}>b</p><style>.stack { display: flex; flex-direction: column; }</style>',
      SHARED,
    ],
    [
      '<div class="flex flex-col gap-2"><p>a</p></div><style>p { margin: 4px; }</style>',
      "a child with margin-top in a column",
    ],
    [
      '<div class="flex items-center gap-2"><p class="half">a</p></div><style>.half { width: 50%; }</style>',
      "a child with this width",
    ],
    [
      '<div class="flex flex-col gap-2"><p style="width: {w}px">a</p></div>',
      "a child with a dynamic class or style",
    ],
  ];
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "Lowering.svelte"),
    [
      column,
      layered,
      ...lowered.map(([source]) => source),
      ...refused.map(([source]) => source),
      ...[...twins, ...styled, ...styledRefusals].map(([source]) => source),
      ...unshaped,
    ].join("\n"),
  );
  const { table } = await buildClassTable({
    root: path.resolve(import.meta.dirname, ".."),
    css: path.join(dir, "app.css"),
    sources: [dir],
    fonts: {},
  });

  it("lowers a static column to a stack with explicit spacing and a source map", () => {
    const result = lowerMarkup(column, table, "Lowering.svelte");
    expect(result?.code).toBe(
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch" class="p-4 bg-red-500">\n  <div class="h-5"></div>\n  {#each items as item}<div class="h-5 w-10"></div>{/each}\n</sn:column>',
    );
    const map = new TraceMap(JSON.stringify(result?.map));
    expect(originalPositionFor(map, { line: 2, column: 2 })).toMatchObject({
      source: "Lowering.svelte",
      line: 2,
      column: 2,
    });
  });

  it("lowers a relative column and keeps its absolute children as layers", () => {
    expect(lowerMarkup(layered, table)?.code).toBe(
      '<sn:column loweredfrom="div" spacing={8} alignment="leading" boxitems="stretch" class="p-4"><div class="absolute inset-0 -z-10 bg-blue-500"></div><div class="h-5"></div><div class="absolute -top-1 -right-1 size-2"></div></sn:column>',
    );
  });

  it("lowers a row whose ios: attribute the preprocess kept", () => {
    const source =
      rewriteMarkup(
        '<div class="flex items-center gap-2 w-fit" ios:rotor="Rows"><p>a</p></div>',
        "A.svelte",
      )?.code ?? "";
    expect(lowerMarkup(source, table)?.code).toBe(
      '<!-- svelte-ignore attribute_illegal_colon --><sn:row loweredfrom="div" spacing={8} alignment="center" boxitems="native" class="w-fit" ios:rotor="Rows"><p>a</p></sn:row>',
    );
  });

  it.each(lowered)("lowers %s", (source, code) => {
    expect(lowerMarkup(source, table)?.code).toBe(code);
  });

  it("writes loweredfrom unless the build is a production build", () => {
    const source = '<section class="flex flex-col gap-2"><p>a</p></section>';
    const development = lowerMarkup(source, table)?.code;
    const production = lowerMarkup(source, table, undefined, [], true)?.code;
    expect(development).toContain('loweredfrom="section"');
    expect(production).not.toContain("loweredfrom");
    expect(production).toContain("<sn:column");
  });

  it.each([...twins, ...styled])("lowers %s", (source, code) => {
    expect(lowerMarkup(source, table)?.code).toBe(code);
  });

  it.each([...refused, ...styledRefusals])(
    "refuses %s because of %s",
    (source, reason) => {
      expect(explainMarkup(source, table)[0]?.reason).toBe(reason);
      expect(lowerMarkup(source, table)).toBeNull();
    },
  );

  it.each(unshaped)("keeps %s a div", (source) => {
    expect(lowerMarkup(source, table)?.code ?? source).not.toContain(
      "sn:shape",
    );
  });

  it("lowers sectioning boxes but not a section's header or footer slot", () => {
    expect(
      lowerMarkup(
        '<sn-section><header class="flex flex-col gap-2"><p>a</p></header></sn-section><nav class="flex flex-col gap-2"><div class="h-5"></div></nav><button class="flex flex-col gap-2"><div class="h-5"></div></button>',
        table,
      )?.code,
    ).toBe(
      '<sn-section><header class="flex flex-col gap-2"><p>a</p></header></sn-section><sn:column loweredfrom="nav" spacing={8} alignment="leading" boxitems="stretch"><div class="h-5"></div></sn:column><button class="flex flex-col gap-2"><div class="h-5"></div></button>',
    );
  });

  it("keeps a div that another component's global rule can select", () => {
    const a = '<div class="flex flex-col gap-2"><div class="h-5"></div></div>';
    const b =
      '<style>\n  :global(div) .x { color: red; }\n</style>\n<p class="x">b</p>';
    const global = globalSubjects(b);
    expect(lowerMarkup(a, table, "A.svelte")?.code).toContain("<sn:column");
    expect(lowerMarkup(a, table, "A.svelte", global)).toBeNull();
    expect(explainMarkup(a, table, "A.svelte", global)[0]?.reason).toBe(
      "a global stylesheet rule selects it",
    );
    expect(
      lowerMarkup(
        a,
        table,
        "A.svelte",
        globalSubjects("<style>:global(.other) { }</style>"),
      ),
    ).not.toBeNull();
    expect(
      lowerMarkup(
        a,
        table,
        "A.svelte",
        globalSubjects("<style>:global { .flex.gap-2 { margin: 0 } }</style>"),
      ),
    ).toBeNull();
  });
});

describe("box style tags", () => {
  it("names every tag the Swift host reads with the number the encoder writes", () => {
    const swift = readFileSync(
      path.resolve(import.meta.dirname, "../Sources/SvelteNative/BoxTag.swift"),
      "utf8",
    );
    let count = 0;
    for (const [, name = "", tag] of swift.matchAll(
      /static let (\w+): Double = (\d+)/g,
    )) {
      count += 1;
      const property = name.replaceAll(
        /[A-Z]/g,
        (letter) => `-${letter.toLowerCase()}`,
      );
      expect({ property, tag: Number(tag) }).toEqual({
        property,
        tag: TAG_OF.get(property)?.tag,
      });
    }
    expect(count).toBeGreaterThan(0);
  });
});
