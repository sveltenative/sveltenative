import type { Browser } from "playwright";
import type { AST } from "svelte/compiler";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { parse } from "svelte/compiler";
import { compile } from "tailwindcss";
import type { ClassTable, State } from "../../src/tailwind/runtime.ts";
import type { LayoutFixture, LayoutNode } from "./fixtures.ts";
import { buildClassTable } from "../../src/tailwind/build.ts";
import { LOWERING_STATE, lowerMarkup } from "../../src/tailwind/lower.ts";
import { resolveClasses } from "../../src/tailwind/runtime.ts";

type Frame = [number, number, number, number];

type ResolvedNode = {
  id: number;
  tag: string;
  text?: string;
  attributes: Record<string, unknown>;
  children: Array<ResolvedNode>;
};

export type ResolvedFixture = Omit<LayoutFixture, "root"> & {
  root: ResolvedNode;
  frames?: Record<string, Frame>;
};

const root = path.resolve(import.meta.dirname, "../..");
const AHEM = path.join(root, "Tests/SvelteNativeTests/Fixtures/Ahem.ttf");
export const OUTPUT = path.join(
  root,
  "Tests/SvelteNativeTests/Fixtures/layout-differential.json",
);

const inlineTags = new Set(["span", "strong", "a"]);

function walk(node: LayoutNode, visit: (node: LayoutNode) => void): void {
  visit(node);
  const children = node.children ?? [];
  for (const child of children) walk(child, visit);
}

function source(node: LayoutNode): string {
  if (node.tag === "#text") return node.text ?? "";
  const tag = node.tag ?? "div";
  const children =
    node.text ?? (node.children ?? []).map((child) => source(child)).join("");
  const markdown = node.isMarkdown === true ? " markdown" : "";
  return `<${tag} class="${node.classes ?? ""}"${markdown}>${children}</${tag}>`;
}

function literal(value: AST.Attribute["value"]): unknown {
  if (value === true) return true;
  if (Array.isArray(value))
    return value
      .map((part) => (part.type === "Text" ? part.data : ""))
      .join("");
  const { expression } = value;
  return expression.type === "Literal" ? expression.value : null;
}

function lowered(
  fixture: LayoutFixture,
  table: ClassTable,
  state: State,
): ResolvedNode {
  const markup = source(fixture.root);
  const code = lowerMarkup(markup, table)?.code;
  if (code == null) throw new Error(`${fixture.name} doesn't lower`);
  let next = 0;
  const resolve = (element: AST.RegularElement): ResolvedNode => {
    const attributes: Record<string, unknown> = {};
    let classes = "";
    for (const attribute of element.attributes)
      if (attribute.type === "Attribute") {
        if (attribute.name === "class")
          classes = String(literal(attribute.value));
        else attributes[attribute.name] = literal(attribute.value);
      }
    const { nodes } = element.fragment;
    const isText = element.name === "p" || inlineTags.has(element.name);
    const isMixed =
      isText && nodes.some((node) => node.type === "RegularElement");
    const text = nodes.find((node) => node.type === "Text");
    return {
      id: ++next,
      tag: element.name,
      text: isText && !isMixed ? text?.data : undefined,
      attributes: {
        ...(classes !== "" &&
          resolveClasses(table, element.name, classes, state).attrs),
        ...attributes,
      },
      children: nodes.flatMap((node): Array<ResolvedNode> => {
        if (node.type === "RegularElement") return [resolve(node)];
        if (isMixed && node.type === "Text")
          return [
            {
              id: ++next,
              tag: "#text",
              text: node.data,
              attributes: {},
              children: [],
            },
          ];
        return [];
      }),
    };
  };
  const root = parse(code, { modern: true }).fragment.nodes.find(
    (node) => node.type === "RegularElement",
  );
  if (root?.type !== "RegularElement")
    throw new Error(`${fixture.name} doesn't lower`);
  return resolve(root);
}

function classesOf(fixtures: Array<LayoutFixture>): Array<string> {
  const classes = new Set<string>();
  for (const fixture of fixtures)
    walk(fixture.root, (node) => {
      const names = `${node.classes ?? ""} ${node.equivalent ?? ""}`.split(
        /\s+/,
      );
      for (const name of names) if (name !== "") classes.add(name);
    });
  return [...classes];
}

export async function resolveFixtures(
  fixtures: Array<LayoutFixture>,
): Promise<Array<ResolvedFixture>> {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-layout-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  const tags = fixtures.flatMap((fixture) => {
    const lines: Array<string> = [];
    walk(fixture.root, (node) => {
      if (node.tag !== "#text")
        lines.push(
          `<${node.tag ?? "div"} class="${node.classes ?? ""}"></${node.tag ?? "div"}>`,
        );
    });
    return lines;
  });
  writeFileSync(path.join(dir, "Fixtures.svelte"), tags.join("\n"));
  const { table } = await buildClassTable({
    root,
    css: path.join(dir, "app.css"),
    sources: [dir],
    fonts: {},
  });
  return fixtures.map((fixture) => {
    const state = { ...LOWERING_STATE, rtl: fixture.isRightToLeft === true };
    if (fixture.isLowered === true)
      return { ...fixture, root: lowered(fixture, table, state) };
    let next = 0;
    const resolve = (node: LayoutNode): ResolvedNode => {
      const tag = node.tag ?? "div";
      const classes = node.classes ?? "";
      return {
        id: ++next,
        tag,
        text: node.text,
        attributes: {
          ...(classes !== "" &&
            resolveClasses(table, tag, classes, state).attrs),
          ...(node.isMarkdown === true && { markdown: true }),
          ...node.attributes,
        },
        children: (node.children ?? []).map((child) => resolve(child)),
      };
    };
    return { ...fixture, root: resolve(fixture.root) };
  });
}

function markup(node: LayoutNode, ids: { next: number }): string {
  if (node.tag === "#text") {
    ids.next += 1;
    return node.text ?? "";
  }
  const id = ++ids.next;
  const children =
    node.text ??
    (node.children ?? []).map((child) => markup(child, ids)).join("");
  const classes = `${node.classes ?? ""} ${node.equivalent ?? ""}`.trim();
  if (node.tag != null && inlineTags.has(node.tag))
    return `<${node.tag} class="${classes}">${children}</${node.tag}>`;
  return `<div data-id="${String(id)}" class="${classes}">${children}</div>`;
}

async function stylesheet(fixtures: Array<LayoutFixture>): Promise<string> {
  const compiler = await compile('@import "tailwindcss";', {
    base: root,
    loadStylesheet: async (id, base) => {
      const file = createRequire(path.join(base, "noop.js")).resolve(
        id === "tailwindcss" ? "tailwindcss/index.css" : id,
      );
      return {
        path: file,
        base: path.dirname(file),
        content: await readFile(file, "utf8"),
      };
    },
  });
  return compiler.build(classesOf(fixtures));
}

export async function measureFixtures(
  browser: Browser,
  fixtures: Array<ResolvedFixture>,
  sources: Array<LayoutFixture>,
): Promise<Array<ResolvedFixture>> {
  const css = await stylesheet(sources);
  const font = readFileSync(AHEM).toString("base64");
  const page = await browser.newPage();
  const measured: Array<ResolvedFixture> = [];
  for (const [index, fixture] of fixtures.entries()) {
    const source = sources[index];
    if (source == null) continue;
    const height =
      fixture.height == null ? "" : `height:${String(fixture.height)}px;`;
    await page.setContent(`<!doctype html><html><head><style>${css}
@font-face { font-family: Ahem; src: url(data:font/ttf;base64,${font}); }
body { margin: 0; }
#root { font: 10px/1 Ahem; width: ${String(fixture.width)}px; ${height} }
#root a { color: inherit; text-decoration: none; }
</style></head><body><div id="root" dir="${fixture.isRightToLeft === true ? "rtl" : "ltr"}">${markup(source.root, { next: 0 })}</div></body></html>`);
    await page.evaluate(async () => document.fonts.ready);
    const frames = await page.evaluate(() => {
      const origin = document
        .querySelector('[data-id="1"]')
        ?.getBoundingClientRect();
      const result: Record<string, [number, number, number, number]> = {};
      const elements = document.querySelectorAll<HTMLElement>("[data-id]");
      for (const element of elements) {
        const rect = element.getBoundingClientRect();
        result[element.dataset.id ?? ""] = [
          Math.round((rect.x - (origin?.x ?? 0)) * 100) / 100,
          Math.round((rect.y - (origin?.y ?? 0)) * 100) / 100,
          Math.round(rect.width * 100) / 100,
          Math.round(rect.height * 100) / 100,
        ];
      }
      return result;
    });
    measured.push({ ...fixture, frames });
  }
  await page.close();
  return measured;
}
