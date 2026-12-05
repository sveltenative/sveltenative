import type { AtRule, Container, Root, Rule } from "postcss";
import type { compile } from "tailwindcss";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import { parse } from "svelte/compiler";
import { parseSync } from "vite";
import type {
  Attributes,
  ClassTable,
  State,
  Rule as TableRule,
} from "./runtime.ts";
import type { Token } from "./tokens.ts";
import type { Declaration, Mapping, Patch } from "./utilities.ts";
import type { Lookup } from "./values.ts";
import { classKey, hasDynamic, resolveClasses } from "./runtime.ts";
import { tokensOf } from "./tokens.ts";
import { mapCandidate, NO_EQUIVALENT } from "./utilities.ts";
import { fixedPixels, SCHEME } from "./values.ts";

export type BuildOptions = {
  root: string;
  css: string;
  sources: Array<string>;
  fonts: Record<string, string>;
  ignore?: Array<string>;
  tokens?: boolean;
};

export type BuildResult = {
  table: ClassTable;
  warnings: Array<string>;
  files: Array<string>;
  tokens: Array<Token>;
};

const DEFAULT_THEME = 4;

type Context = { tag?: string; text: string; file: string };
type Entry = { declaration: Declaration; wraps: Array<AtRule> };
type Group = {
  candidate: string;
  when: Array<string>;
  target?: "hovered" | "pressed";
  order: number;
  important: boolean;
  declarations: Array<Declaration>;
  problems: Set<string>;
};

const SCRIPTS = new Set([".ts", ".js", ".tsx", ".jsx"]);
const EXTENSIONS = new Set([".svelte", ".html", ...SCRIPTS]);
const STRING = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const STATIC_CLASS = /<([a-z][\w:-]*)\b[^>]*?\sclass=(?:"([^"]*)"|'([^']*)')/g;
const EXPRESSION_CLASS = /\bclass=\{([^{}]*)\}/g;
const CLASS_CALL = /\b(?:cn|clsx|cx|twMerge|twJoin|tv|cva)\(([^()]*)\)/g;
const CLASS_HELPERS = new Set([
  "cn",
  "clsx",
  "cx",
  "twMerge",
  "twJoin",
  "tv",
  "cva",
]);
const CLASS_NAME = /\.((?:\\[0-9a-f]{1,6}\s?|\\[^0-9a-f\n]|[\w-])+)/gi;
const ROOT_PART =
  /^(?::root|:host|html|:where\(:root\))(?::not\(\[data-theme\]\))?$/;
const THEME_PART = /^\[data-theme=(["']?)([\w-]+)\1\]$/;
const DARK_ROOT_SELECTOR = /^(?::root|html)?\.dark$/;
const DEFAULTS: Record<string, string> = {
  "--tw-ring-offset-width": "0px",
  "--tw-ring-offset-shadow": "0 0 #0000",
  "--tw-ring-shadow": "0 0 #0000",
  "--tw-inset-shadow": "0 0 #0000",
  "--tw-inset-ring-shadow": "0 0 #0000",
  "--tw-shadow": "0 0 #0000",
  "--tw-gradient-position": "to bottom",
};
const PSEUDO_ALLOWED = new Set([
  "where",
  "is",
  "not",
  "hover",
  "active",
  "disabled",
]);
const NEUTRAL: State = {
  dark: false,
  width: 0,
  height: 0,
  reduceMotion: false,
  rtl: false,
  disabled: false,
  platform: "unknown",
  idiom: "phone",
  increaseContrast: false,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  pixelRatio: 1,
  fontScale: 1,
  containers: {},
};

function sourceFiles(directories: Array<string>): Array<string> {
  const found: Array<string> = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory)) {
      if (entry === "node_modules" || entry.startsWith(".")) continue;
      const full = path.join(directory, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (EXTENSIONS.has(path.extname(entry))) found.push(full);
    }
  };
  for (const directory of directories) walk(directory);
  return found;
}

function unescapeName(name: string): string {
  return name.replaceAll(
    /\\([0-9a-f]{1,6})\s?|\\(.)/gi,
    (_, hex: string | undefined, char: string | undefined = "") =>
      hex != null ? String.fromCodePoint(Number.parseInt(hex, 16)) : char,
  );
}

function stringsIn(text: string): Array<string> {
  return Array.from(text.matchAll(STRING), (match) => match[2] ?? "");
}

function valuesOf(text: string, pattern: RegExp): Array<string> {
  const values: Array<string> = [];
  for (const match of text.matchAll(pattern))
    values.push(...stringsIn(match[1] ?? ""));
  return values;
}

type SyntaxNode = Readonly<Record<string, unknown>>;

function isSyntaxNode(value: unknown): value is SyntaxNode {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function childrenOf(node: SyntaxNode): Array<unknown> {
  const children: Array<unknown> = [];
  for (const [key, child] of Object.entries(node))
    if (key !== "loc" && key !== "metadata") children.push(child);
  return children;
}

function walk(value: unknown, visit: (node: SyntaxNode) => void): void {
  const pending: Array<unknown> = [value];
  for (let index = 0; index < pending.length; index += 1) {
    const current = pending[index];
    if (Array.isArray(current)) pending.push(...(current as Array<unknown>));
    else if (isSyntaxNode(current)) {
      if (typeof current.type === "string") visit(current);
      pending.push(...childrenOf(current));
    }
  }
}

function literalOf(node: SyntaxNode): string | undefined {
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value;
  if (node.type !== "TemplateElement" || !isSyntaxNode(node.value))
    return undefined;
  const { cooked } = node.value;
  return typeof cooked === "string" ? cooked : undefined;
}

const COMPARISONS = new Set(["===", "!==", "==", "!=", "in", "instanceof"]);

function keyOf(property: SyntaxNode): string | undefined {
  const { key } = property;
  if (property.computed === true || !isSyntaxNode(key)) return undefined;
  if (key.type === "Identifier" && typeof key.name === "string")
    return key.name;
  return literalOf(key);
}

function classChildren(node: SyntaxNode, found: Array<string>): Array<unknown> {
  if (
    node.type === "BinaryExpression" &&
    COMPARISONS.has(String(node.operator))
  )
    return [];
  if (node.type === "MemberExpression") return [node.object];
  if (node.type === "Property") {
    const key = keyOf(node);
    if (key != null) found.push(key);
    return [node.value];
  }
  const literal = literalOf(node);
  if (literal != null && literal.trim() !== "") found.push(literal);
  return childrenOf(node);
}

function literalsIn(value: unknown): Array<string> {
  const found: Array<string> = [];
  const pending: Array<unknown> = [value];
  for (let index = 0; index < pending.length; index += 1) {
    const current = pending[index];
    if (Array.isArray(current)) pending.push(...(current as Array<unknown>));
    else if (isSyntaxNode(current))
      pending.push(...classChildren(current, found));
  }
  return found;
}

function textOf(node: unknown): string | undefined {
  if (!isSyntaxNode(node) || node.type !== "Text") return undefined;
  return typeof node.data === "string" ? node.data : undefined;
}

function classContexts(
  element: SyntaxNode,
  value: unknown,
  file: string,
): Array<Context> {
  const parts: Array<unknown> = Array.isArray(value) ? value : [value];
  const texts = parts.map((part) => textOf(part));
  const tag =
    element.type === "RegularElement" && typeof element.name === "string"
      ? element.name
      : undefined;
  if (texts.every((text) => text != null))
    return [{ tag, text: texts.join(""), file }];
  const contexts: Array<Context> = [];
  for (const [index, part] of parts.entries()) {
    const text = texts[index];
    const found = text == null ? literalsIn(part) : [text];
    for (const item of found) contexts.push({ text: item, file });
  }
  return contexts;
}

function helperContexts(node: SyntaxNode, file: string): Array<Context> {
  const { callee } = node;
  const isHelper =
    node.type === "CallExpression" &&
    isSyntaxNode(callee) &&
    callee.type === "Identifier" &&
    CLASS_HELPERS.has(String(callee.name));
  return isHelper
    ? literalsIn(node.arguments).map((text) => ({ text, file }))
    : [];
}

function attributeContexts(
  node: SyntaxNode,
  file: string,
  words: Array<string>,
): Array<Context> {
  const contexts: Array<Context> = [];
  const attributes: Array<unknown> = Array.isArray(node.attributes)
    ? node.attributes
    : [];
  for (const attribute of attributes) {
    if (!isSyntaxNode(attribute) || attribute.type !== "Attribute") continue;
    if (attribute.name === "class") {
      contexts.push(...classContexts(node, attribute.value, file));
      continue;
    }
    const parts: Array<unknown> = Array.isArray(attribute.value)
      ? attribute.value
      : [];
    for (const part of parts) {
      const text = textOf(part);
      if (text != null) words.push(text);
    }
  }
  return contexts;
}

function svelteContextsOf(
  file: string,
  text: string,
): { contexts: Array<Context>; words: Array<string> } | undefined {
  let root: unknown;
  try {
    root = parse(text, { modern: true });
  } catch {
    return undefined;
  }
  const contexts: Array<Context> = [];
  const words: Array<string> = [];
  walk(root, (node) => {
    const literal = literalOf(node);
    if (literal != null) words.push(literal);
    if (node.type === "ClassDirective" && typeof node.name === "string")
      words.push(node.name);
    contexts.push(
      ...helperContexts(node, file),
      ...attributeContexts(node, file, words),
    );
  });
  return {
    contexts,
    words: [...words, ...contexts.map((context) => context.text)]
      .flatMap((value) => value.split(/\s+/))
      .filter((word) => word !== ""),
  };
}

function scriptContextsOf(
  file: string,
  text: string,
): { contexts: Array<Context>; words: Array<string> } | undefined {
  const { program, errors } = parseSync(file, text);
  if (errors.length > 0) return undefined;
  const contexts: Array<Context> = [];
  const words: Array<string> = [];
  walk(program, (node) => {
    const literal = literalOf(node);
    if (literal != null) words.push(literal);
    contexts.push(...helperContexts(node, file));
  });
  return {
    contexts,
    words: [...words, ...contexts.map((context) => context.text)]
      .flatMap((value) => value.split(/\s+/))
      .filter((word) => word !== ""),
  };
}

function contextsOf(
  file: string,
  text: string,
): { contexts: Array<Context>; words: Array<string> } {
  const parsed = file.endsWith(".svelte")
    ? svelteContextsOf(file, text)
    : SCRIPTS.has(path.extname(file))
      ? scriptContextsOf(file, text)
      : undefined;
  if (parsed != null) return parsed;
  const contexts: Array<Context> = Array.from(
    text.matchAll(STATIC_CLASS),
    (match) => ({ tag: match[1], text: match[2] ?? match[3] ?? "", file }),
  );
  for (const pattern of [EXPRESSION_CLASS, CLASS_CALL])
    contexts.push(
      ...valuesOf(text, pattern).map((value) => ({ text: value, file })),
    );
  const words = [
    ...stringsIn(text),
    ...contexts.map((context) => context.text),
  ].flatMap((value) => value.split(/\s+/));
  return { contexts, words: words.filter((word) => word !== "") };
}

function stylesheetLoader(
  root: string,
): (
  id: string,
  from: string,
) => Promise<{ path: string; base: string; content: string }> {
  const requireFrom = createRequire(path.join(root, "package.json"));
  return async (id, from) => {
    const resolved =
      id.startsWith(".") || id.startsWith("/")
        ? path.resolve(from, id)
        : (styleExport(id, from) ?? stylesheetPath(requireFrom, id));
    return {
      path: resolved,
      base: path.dirname(resolved),
      content: readFileSync(resolved, "utf8"),
    };
  };
}

type ModuleLoader = NonNullable<
  NonNullable<Parameters<typeof compile>[1]>["loadModule"]
>;

function moduleLoader(): ModuleLoader {
  return async (id, base) => {
    const resolved =
      id.startsWith(".") || id.startsWith("/")
        ? path.resolve(base, id)
        : createRequire(path.join(base, "package.json")).resolve(id);
    const loaded = (await import(pathToFileURL(resolved).href)) as {
      default?: unknown;
    };
    return {
      path: resolved,
      base: path.dirname(resolved),
      module: (loaded.default ?? loaded) as Awaited<
        ReturnType<ModuleLoader>
      >["module"],
    };
  };
}

function packageFolder(name: string, from: string): string | undefined {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    if (path.dirname(folder) === folder) return undefined;
  }
}

function exportTarget(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value == null || typeof value !== "object") return undefined;
  const conditions = value as Record<string, unknown>;
  for (const condition of ["style", "import", "default"]) {
    const target = exportTarget(conditions[condition]);
    if (target != null) return target;
  }
  return undefined;
}

function subpathTarget(exports: unknown, subpath: string): string | undefined {
  if (exports == null || typeof exports !== "object") {
    return subpath === "." ? exportTarget(exports) : undefined;
  }
  const entries = exports as Record<string, unknown>;
  if (Object.keys(entries).every((key) => !key.startsWith("."))) {
    return subpath === "." ? exportTarget(entries) : undefined;
  }
  const exact = exportTarget(entries[subpath]);
  if (exact != null) return exact;
  for (const [key, value] of Object.entries(entries)) {
    const star = key.indexOf("*");
    if (star === -1) continue;
    const [prefix, suffix] = [key.slice(0, star), key.slice(star + 1)];
    if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) continue;
    const match = subpath.slice(prefix.length, subpath.length - suffix.length);
    return exportTarget(value)?.replaceAll("*", () => match);
  }
  return undefined;
}

function styleExport(id: string, from: string): string | undefined {
  const parts = id.split("/");
  const size = id.startsWith("@") ? 2 : 1;
  const rest = parts.slice(size).join("/");
  const folder = packageFolder(parts.slice(0, size).join("/"), from);
  if (folder == null) return undefined;
  const manifest = JSON.parse(
    readFileSync(path.join(folder, "package.json"), "utf8"),
  ) as { exports?: unknown };
  const target = subpathTarget(
    manifest.exports,
    rest === "" ? "." : `./${rest}`,
  );
  return target?.endsWith(".css") === true
    ? path.join(folder, target)
    : undefined;
}

function stylesheetPath(requireFrom: NodeJS.Require, id: string): string {
  if (id === "tailwindcss") return requireFrom.resolve("tailwindcss/index.css");
  let found: string;
  try {
    found = requireFrom.resolve(id);
  } catch (error) {
    try {
      return requireFrom.resolve(`${id}/index.css`);
    } catch {
      throw error;
    }
  }
  return found.endsWith(".css")
    ? found
    : requireFrom.resolve(`${id}/index.css`);
}

function environmentOf(content: string): { when: string } | null {
  const contrast = /^prefers-contrast:\s*(more|less)$/.exec(content);
  if (contrast != null) return { when: `contrast:${contrast[1]}` };
  const orientation = /^orientation:\s*(portrait|landscape)$/.exec(content);
  if (orientation != null) return { when: `orientation:${orientation[1]}` };
  if (/^(?:ios|android)$/.test(content)) return { when: `platform:${content}` };
  if (content === "native") return { when: "native" };
  if (/^display-mode:\s*tv$/.test(content)) return { when: "idiom:tv" };
  return null;
}

function conditionOf(
  content: string,
  isNegated: boolean,
): { when?: string; threshold?: number } | null {
  if (/^(?:hover|any-hover|pointer|any-pointer)\b/.test(content)) return {};
  const motion = /^prefers-reduced-motion:\s*(reduce|no-preference)$/.exec(
    content,
  );
  if (motion != null)
    return {
      when: (motion[1] === "reduce") !== isNegated ? "reduce-motion" : "motion",
    };
  const scheme = /^prefers-color-scheme:\s*(dark|light)$/.exec(content);
  if (scheme != null)
    return { when: (scheme[1] === "dark") !== isNegated ? "dark" : "light" };
  if (!isNegated) {
    const environment = environmentOf(content);
    if (environment != null) return environment;
  }
  const minimum = /^(?:width\s*>=|min-width:)\s*([\d.]+(?:rem|px|em))$/.exec(
    content,
  );
  const maximum = /^(?:width\s*<|max-width:)\s*([\d.]+(?:rem|px|em))$/.exec(
    content,
  );
  const limit = minimum?.[1] ?? maximum?.[1];
  if (limit == null) return null;
  const threshold = fixedPixels(limit, 16);
  const isAtLeast = (minimum != null) !== isNegated;
  return { when: `${isAtLeast ? ">=" : "<"}${threshold}`, threshold };
}

function wrapConditions(wrap: AtRule): {
  when: Array<string>;
  thresholds: Array<number>;
  problem?: string;
} {
  let params = wrap.params.trim();
  const isNegated = params.startsWith("not all and ");
  if (isNegated) params = params.slice("not all and ".length);
  const when: Array<string> = [];
  const thresholds: Array<number> = [];
  for (const term of params.split(/\s+and\s+/)) {
    const content = term
      .trim()
      .replace(/^\((.*)\)$/, "$1")
      .trim();
    const condition = conditionOf(content, isNegated);
    if (condition == null)
      return {
        when,
        thresholds,
        problem: `the media query "${wrap.params.trim()}" isn't supported`,
      };
    if (condition.when != null) when.push(condition.when);
    if (condition.threshold != null) thresholds.push(condition.threshold);
  }
  return { when, thresholds };
}

function containerConditionOf(wrap: AtRule): string | null {
  const match =
    /^(?:([\w-]+)\s+)?\(\s*width\s*(>=|<)\s*([\d.]+(?:rem|px|em))\s*\)$/.exec(
      wrap.params.trim(),
    );
  if (match == null) return null;
  const [, name = "", operator = ">=", limit = "0"] = match;
  return `container:${name}:${operator}${fixedPixels(limit, 16)}`;
}

function wrapOf(wrap: AtRule): {
  when: Array<string>;
  thresholds: Array<number>;
  problem?: string;
} {
  const name = wrap.name.toLowerCase();
  if (name === "supports") {
    const params = wrap.params.trim();
    const isWebOnly =
      params === "selector(div > div)" || /^not[\s(]/.test(params);
    return { when: isWebOnly ? ["web"] : [], thresholds: [] };
  }
  if (name === "layer") return { when: [], thresholds: [] };
  if (name === "container") {
    const condition = containerConditionOf(wrap);
    if (condition == null)
      return {
        when: [],
        thresholds: [],
        problem: `the container query "${wrap.params.trim()}" isn't supported`,
      };
    return { when: [condition], thresholds: [] };
  }
  if (name !== "media")
    return { when: [], thresholds: [], problem: `@${name} isn't supported` };
  return wrapConditions(wrap);
}

export function conditionsOf(wraps: Array<AtRule>): {
  when: Array<string>;
  thresholds: Array<number>;
  problem?: string;
} {
  const when: Array<string> = [];
  const thresholds: Array<number> = [];
  for (const wrap of wraps) {
    const found = wrapOf(wrap);
    when.push(...found.when);
    thresholds.push(...found.thresholds);
    if (found.problem != null)
      return { when, thresholds, problem: found.problem };
  }
  return { when, thresholds };
}

function selectorProblem(own: string): string | undefined {
  if (own.includes("::")) return "pseudo-elements don't exist in SwiftUI";
  if (own.includes("[")) return "attribute selectors don't exist in SwiftUI";
  if (/[\s>+~*]/.test(own))
    return "it styles other elements, such as children or siblings, and a class only styles its own element";
  for (const match of own.matchAll(/:([a-z-]+)/g)) {
    const name = match[1] ?? "";
    if (!PSEUDO_ALLOWED.has(name))
      return `the :${name} state has no native equivalent`;
  }
  return undefined;
}

function stateOf(selector: string): {
  when: Array<string>;
  target?: "hovered" | "pressed";
  problems: Array<string>;
  ignored: boolean;
} {
  if (
    selector.includes("-webkit-scrollbar") ||
    /:focus(?:-visible|-within)?\b/.test(selector)
  )
    return { when: [], problems: [], ignored: true };
  const when: Array<string> = [];
  const problems: Array<string> = [];
  let target: "hovered" | "pressed" | undefined;
  let own = selector
    .replaceAll(/\\[0-9a-f]{1,6}\s?/gi, "_")
    .replaceAll(/\\./g, "");
  const children = /^:where\((.+) > :not\(:last-child\)\)$/.exec(own);
  if (children != null) own = children[1] ?? "";
  const group =
    /^:is\(:where\(\.group[\w-]*\):(hover|active) ([^ )]+)\)(.*)$/.exec(own);
  if (group != null) {
    target = group[1] === "hover" ? "hovered" : "pressed";
    own = `${group[2] ?? ""}${group[3] ?? ""}`;
  }
  own = own.replace(
    /:where\(:dir\((rtl|ltr)\), \[dir=["']?\1["']?\], \[dir=["']?\1["']?\] \*\)/,
    (_, direction: string) => {
      when.push(direction);
      return "";
    },
  );
  own = own.replaceAll(
    /:not\(:where\((?:html|:root)?(?:\[[^\]]*\])+ \*\)\)/g,
    "",
  );
  own = own.replace(/:(?:is|where)\((?:\.dark, )?\.dark \*\)/, () => {
    when.push("dark");
    return "";
  });
  own = own.replaceAll(/:not\(:disabled\)|:enabled\b/g, () => {
    when.push("enabled");
    return "";
  });
  const negated = /:not\(:(hover|active)\)/.exec(own)?.[1];
  if (negated != null)
    return {
      when,
      problems: [
        `:not(:${negated}) has no native equivalent, because the hovered and pressed states only add to an element`,
      ],
      ignored: false,
    };
  if (target == null && /:hover\b/.test(own)) target = "hovered";
  else if (target == null && /:active\b/.test(own)) target = "pressed";
  if (/:disabled\b/.test(own)) when.push("disabled");
  const problem = selectorProblem(own);
  if (problem != null) problems.push(problem);
  return { when, target, problems, ignored: false };
}

export function declarationsOf(
  node: Container,
  wraps: Array<AtRule>,
): Array<Entry> {
  const entries: Array<Entry> = [];
  const children = node.nodes ?? [];
  for (const child of children) {
    if (child.type === "decl")
      entries.push({
        declaration: {
          property: child.prop,
          value: child.value,
          important: child.important ?? false,
        },
        wraps,
      });
    else if (child.type === "atrule")
      entries.push(...declarationsOf(child, [...wraps, child]));
  }
  return entries;
}

function nested(selectors: Array<string>, parent: string): string {
  const outer = parent.includes(",") ? `:is(${parent})` : parent;
  return selectors
    .map((selector) =>
      selector.includes("&")
        ? selector.replaceAll("&", () => outer)
        : `${outer} ${selector}`,
    )
    .join(", ");
}

export function eachRule(
  container: Container,
  wraps: Array<AtRule>,
  visit: (selector: string, rule: Rule, wraps: Array<AtRule>) => void,
  parent?: string,
): void {
  const children = container.nodes ?? [];
  for (const child of children) {
    if (child.type === "rule") {
      const selector =
        parent == null ? child.selector : nested(child.selectors, parent);
      visit(selector, child, wraps);
      eachRule(child, wraps, visit, selector);
    } else if (child.type === "atrule")
      eachRule(child, [...wraps, child], visit, parent);
  }
}

function candidateOf(
  selector: string,
  candidates: ReadonlySet<string>,
): string | undefined {
  let best: string | undefined;
  for (const match of selector.matchAll(CLASS_NAME)) {
    const name = unescapeName(match[1] ?? "");
    if (candidates.has(name) && (best == null || name.length > best.length))
      best = name;
  }
  return best;
}

function initialValueOf(atRule: AtRule): string | undefined {
  const initial = (atRule.nodes ?? []).find(
    (node) => node.type === "decl" && node.prop === "initial-value",
  );
  return initial?.type === "decl" ? initial.value : undefined;
}

function addRootVariables(rule: Rule, globals: Map<string, string>): void {
  for (const declaration of rule.nodes) {
    if (declaration.type === "decl" && declaration.prop.startsWith("--"))
      globals.set(declaration.prop, declaration.value);
  }
}

function isDarkMedia(rule: AtRule): boolean {
  return (
    rule.name === "media" &&
    /^\(\s*prefers-color-scheme:\s*dark\s*\)$/.test(rule.params.trim())
  );
}

type Variables = {
  light: Map<string, string>;
  dark: Map<string, string>;
  theme?: string;
};

function addVariables(rule: Rule, isDark: boolean, variables: Variables): void {
  const selector = rule.selector.trim();
  const isRoot = selector
    .split(",")
    .some(
      (part) =>
        ROOT_PART.test(part.trim()) ||
        (variables.theme != null && part.trim() === variables.theme),
    );
  if (DARK_ROOT_SELECTOR.test(selector)) addRootVariables(rule, variables.dark);
  else if (isRoot)
    addRootVariables(rule, isDark ? variables.dark : variables.light);
}

function walkVariables(
  container: Container,
  isDark: boolean,
  variables: Variables,
): void {
  const children = container.nodes ?? [];
  for (const child of children) {
    if (child.type === "rule") addVariables(child, isDark, variables);
    else if (child.type === "atrule") {
      const initial =
        child.name === "property" ? initialValueOf(child) : undefined;
      if (initial != null) variables.light.set(child.params.trim(), initial);
      walkVariables(child, isDark || isDarkMedia(child), variables);
    }
  }
}

function onlyTheme(root: Container): string | undefined {
  const themes = new Map<string, string>();
  eachRule(root, [], (selector) => {
    for (const part of selector.split(",")) {
      const name = THEME_PART.exec(part.trim())?.[2];
      if (name != null) themes.set(name, part.trim());
    }
  });
  return themes.size === 1 ? themes.values().next().value : undefined;
}

function collectGlobals(root: Container): Variables {
  const variables: Variables = {
    light: new Map(),
    dark: new Map(),
    theme: onlyTheme(root),
  };
  walkVariables(root, false, variables);
  return variables;
}

function lookupFor(
  scheme: "light" | "dark",
  globals: ReadonlyMap<string, string>,
  overrides: ReadonlyMap<string, string> = new Map(),
): (name: string) => string | undefined {
  return (name) =>
    name === SCHEME
      ? scheme
      : (overrides.get(name) ?? globals.get(name) ?? DEFAULTS[name]);
}

function tableRules(group: Group, patch: Patch, sink: Array<TableRule>): void {
  let attrs: Attributes = patch.attrs;
  if (group.target != null) {
    if (Object.keys(attrs).length === 0) return;
    attrs = { [group.target]: attrs };
  }
  const rule: TableRule = { order: group.order, attrs };
  const when = [...group.when, ...(patch.when ?? [])];
  if (when.length > 0) rule.when = when;
  if (hasDynamic(attrs)) rule.dynamic = true;
  if (patch.only != null) rule.only = patch.only;
  if (group.important) rule.important = true;
  sink.push(rule);
}

type StateInfo = ReturnType<typeof stateOf>;

function scanSources(
  sourceList: Array<string>,
  root: string,
): { contexts: Array<Context>; universe: Set<string> } {
  const contexts: Array<Context> = [];
  const universe = new Set<string>();
  for (const file of sourceList) {
    const found = contextsOf(
      path.relative(root, file),
      readFileSync(file, "utf8"),
    );
    contexts.push(...found.contexts);
    for (const word of found.words) universe.add(word);
  }
  return { contexts, universe };
}

async function compileStyles(
  cssPath: string,
  root: string,
  universe: ReadonlySet<string>,
): Promise<Root> {
  const tailwind = await import("tailwindcss");
  const compiler = await tailwind.compile(readFileSync(cssPath, "utf8"), {
    base: path.dirname(cssPath),
    loadStylesheet: stylesheetLoader(root),
    loadModule: moduleLoader(),
  });
  return postcss.parse(compiler.build([...universe]));
}

async function themeTokens(
  cssPath: string,
  root: string,
  variables: Variables,
  fonts: Record<string, string>,
): Promise<Array<Token>> {
  const { __unstable__loadDesignSystem: loadDesignSystem } =
    await import("tailwindcss");
  const design = await loadDesignSystem(readFileSync(cssPath, "utf8"), {
    base: path.dirname(cssPath),
    loadStylesheet: stylesheetLoader(root),
    loadModule: moduleLoader(),
  });
  const values = new Map<string, string>();
  const own: Array<[string, string]> = [];
  for (const [name, { value, options }] of design.theme.entries()) {
    values.set(name, value);
    if (options !== (options | DEFAULT_THEME)) own.push([name, value]);
  }
  for (const [name, value] of variables.light) values.set(name, value);
  return tokensOf(
    own,
    lookupFor("light", values),
    lookupFor("dark", values, variables.dark),
    new Map(Object.entries(fonts)),
  );
}

function addEntry(
  groups: Map<string, Group>,
  problems: Map<string, Set<string>>,
  candidate: string,
  position: number,
  state: StateInfo,
  entry: Entry,
): void {
  const conditions = conditionsOf(entry.wraps);
  if (conditions.problem != null) {
    addProblem(problems, candidate, conditions.problem);
    return;
  }
  const when = [...state.when, ...conditions.when];
  const key = `${candidate}\0${when.join(",")}\0${state.target ?? ""}`;
  let group = groups.get(key);
  if (group == null) {
    group = {
      candidate,
      when,
      target: state.target,
      order: position,
      important: false,
      declarations: [],
      problems: new Set(),
    };
    groups.set(key, group);
  }
  group.declarations.push(entry.declaration);
  if (entry.declaration.important) group.important = true;
}

export function selectorList(list: string): Array<string> {
  const parts: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index++) {
    switch (list.charAt(index)) {
      case "\\": {
        index++;
        break;
      }
      case "(":
      case "[": {
        depth++;
        break;
      }
      case ")":
      case "]": {
        depth--;
        break;
      }
      case ",": {
        if (depth > 0) break;
        parts.push(list.slice(start, index));
        start = index + 1;
        break;
      }
    }
  }
  parts.push(list.slice(start));
  return parts;
}

function groupRules(
  root: Root,
  candidates: ReadonlySet<string>,
  problems: Map<string, Set<string>>,
): { groups: Map<string, Group>; seen: Set<string>; silent: Set<string> } {
  const seen = new Set<string>();
  const silent = new Set<string>();
  const groups = new Map<string, Group>();
  let order = 0;
  eachRule(root, [], (list, rule, wraps) => {
    const position = order++;
    for (const part of selectorList(list)) {
      const selector = part.trim();
      const candidate = candidateOf(selector, candidates);
      if (candidate == null) continue;
      seen.add(candidate);
      const state = stateOf(selector);
      if (state.ignored) {
        silent.add(candidate);
        continue;
      }
      for (const problem of state.problems)
        addProblem(problems, candidate, problem);
      if (state.problems.length > 0) continue;
      for (const entry of declarationsOf(rule, wraps))
        addEntry(groups, problems, candidate, position, state, entry);
    }
  });
  return { groups, seen, silent };
}

type Themes = { light: Lookup; dark: Lookup | null };

function addGroup(
  group: Group,
  themes: Themes,
  fonts: ReadonlyMap<string, string>,
  tokens: Record<string, Array<TableRule>>,
  problems: Map<string, Set<string>>,
): void {
  const isDarkOnly = group.when.includes("dark");
  const map = (theme: Lookup): Mapping =>
    mapCandidate(group.candidate, group.declarations, theme, fonts);
  const mapping = map(
    isDarkOnly ? (themes.dark ?? themes.light) : themes.light,
  );
  for (const problem of mapping.problems)
    addProblem(problems, group.candidate, problem);
  for (const patch of mapping.patches)
    tableRules(group, patch, (tokens[group.candidate] ??= []));
  if (isDarkOnly || themes.dark == null) return;
  const dark = map(themes.dark).patches;
  if (JSON.stringify(dark) === JSON.stringify(mapping.patches)) return;
  const darkGroup = { ...group, when: [...group.when, "dark"] };
  for (const patch of dark)
    tableRules(darkGroup, patch, (tokens[group.candidate] ??= []));
}

function baseBorder(
  root: Root,
  themes: Themes,
  fonts: Record<string, string>,
): Array<TableRule> {
  let declaration: Declaration | undefined;
  eachRule(root, [], (selector, rule, wraps) => {
    if (
      wraps.some((wrap) => wrap.name !== "layer") ||
      selector.split(",").every((part) => part.trim() !== "*")
    )
      return;
    for (const node of rule.nodes)
      if (node.type === "decl" && node.prop === "border-color")
        declaration = {
          property: node.prop,
          value: node.value,
          important: node.important ?? false,
        };
  });
  if (declaration == null) return [];
  const tokens: Record<string, Array<TableRule>> = {};
  const group: Group = {
    candidate: "*",
    when: [],
    order: -1,
    important: false,
    declarations: [declaration],
    problems: new Set(),
  };
  addGroup(group, themes, new Map(Object.entries(fonts)), tokens, new Map());
  return tokens["*"] ?? [];
}

function isThemeVariable(property: string): boolean {
  return property.startsWith("--") && !property.startsWith("--tw-");
}

function hasReference(group: Group, names: ReadonlySet<string>): boolean {
  return group.declarations.some((declaration) =>
    [...names].some((name) => declaration.value.includes(`var(${name}`)),
  );
}

function addCascade(
  combo: Array<Group>,
  readers: Array<Group>,
  themes: Themes,
  fonts: ReadonlyMap<string, string>,
  tokens: Record<string, Array<TableRule>>,
  problems: Map<string, Set<string>>,
): void {
  const host = combo.at(-1);
  if (host == null) return;
  const names = new Set(
    combo.flatMap((group) =>
      group.declarations
        .map((declaration) => declaration.property)
        .filter((property) => isThemeVariable(property)),
    ),
  );
  for (const reader of readers) {
    if (reader.candidate === host.candidate || !hasReference(reader, names))
      continue;
    const sources = [...combo, reader]
      .filter(
        (group, index, list) =>
          list.findIndex((other) => other.candidate === group.candidate) ===
          index,
      )
      .toSorted((a, b) => a.order - b.order);
    const variables = sources.flatMap((group) =>
      group.declarations.filter((declaration) =>
        isThemeVariable(declaration.property),
      ),
    );
    const order = reader.order + 1 - 1 / (combo.length + 1);
    const alone: Record<string, Array<TableRule>> = {};
    addGroup({ ...reader, order }, themes, fonts, alone, new Map());
    const cascaded: Record<string, Array<TableRule>> = {};
    addGroup(
      {
        ...reader,
        order,
        declarations: [
          ...reader.declarations.filter(
            (declaration) => !isThemeVariable(declaration.property),
          ),
          ...variables,
        ],
      },
      themes,
      fonts,
      cascaded,
      new Map(),
    );
    const rules = cascaded[reader.candidate] ?? [];
    if (JSON.stringify(alone[reader.candidate] ?? []) === JSON.stringify(rules))
      continue;
    const partners = sources
      .map((group) => group.candidate)
      .filter((candidate) => candidate !== host.candidate);
    for (const rule of rules)
      (tokens[host.candidate] ??= []).push({ ...rule, with: partners });
    for (const group of combo)
      problems.get(group.candidate)?.delete(NO_EQUIVALENT);
  }
}

function addCascades(
  groups: Iterable<Group>,
  contexts: Array<Context>,
  themes: Themes,
  fonts: ReadonlyMap<string, string>,
  tokens: Record<string, Array<TableRule>>,
  problems: Map<string, Set<string>>,
): void {
  const all = [...groups];
  const setters = all.filter(
    (group) =>
      group.when.length === 0 &&
      group.target == null &&
      group.declarations.some((declaration) =>
        isThemeVariable(declaration.property),
      ),
  );
  const combos = new Map(setters.map((setter) => [setter.candidate, [setter]]));
  for (const context of contexts) {
    const words = new Set(context.text.split(/\s+/));
    const present = setters
      .filter((setter) => words.has(setter.candidate))
      .toSorted((a, b) => a.order - b.order);
    if (present.length > 1)
      combos.set(present.map((group) => group.candidate).join(" "), present);
  }
  for (const combo of combos.values())
    addCascade(combo, all, themes, fonts, tokens, problems);
}

function tokensFor(
  groups: Map<string, Group>,
  contexts: Array<Context>,
  themes: Themes,
  fonts: Record<string, string>,
  problems: Map<string, Set<string>>,
): { tokens: Record<string, Array<TableRule>>; breakpoints: Set<number> } {
  const tokens: Record<string, Array<TableRule>> = {};
  const breakpoints = new Set<number>();
  const fontMap = new Map(Object.entries(fonts));
  for (const group of groups.values()) {
    addGroup(group, themes, fontMap, tokens, problems);
    for (const condition of group.when) {
      const threshold = /^[<>=]+(\d+)$/.exec(condition)?.[1];
      if (threshold != null) breakpoints.add(Number(threshold));
    }
  }
  addCascades(groups.values(), contexts, themes, fontMap, tokens, problems);
  for (const rules of Object.values(tokens))
    rules.sort(
      (a, b) =>
        Number(a.important ?? false) - Number(b.important ?? false) ||
        a.order - b.order,
    );
  return { tokens, breakpoints };
}

function warningsFor(
  contexts: Array<Context>,
  candidates: ReadonlySet<string>,
  seen: ReadonlySet<string>,
  problems: ReadonlyMap<string, ReadonlySet<string>>,
  isIgnored: (token: string) => boolean,
): Array<string> {
  const warnings: Array<string> = [];
  for (const context of contexts) {
    const words = context.text.split(/\s+/).filter((word) => word !== "");
    for (const token of words) {
      if (!candidates.has(token) || isIgnored(token)) continue;
      const messages = problems.get(token) ?? [];
      for (const problem of messages)
        warnings.push(
          `Tailwind class "${token}" in ${context.file} isn't supported by Svelte Native: ${problem}.`,
        );
      if (!seen.has(token))
        warnings.push(
          `"${token}" in ${context.file} isn't a Tailwind utility.`,
        );
    }
  }
  return warnings;
}

function ignoredBy(patterns: Array<string>): (token: string) => boolean {
  const expressions = patterns.map(
    (pattern) =>
      new RegExp(
        `^${pattern.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll("*", ".*")}$`,
      ),
  );
  return (token) => expressions.some((expression) => expression.test(token));
}

function addStatics(table: ClassTable, contexts: Array<Context>): void {
  for (const context of contexts) {
    if (context.tag == null) continue;
    const resolution = resolveClasses(
      table,
      context.tag,
      context.text,
      NEUTRAL,
    );
    if (!resolution.reactive)
      table.statics[classKey(context.tag, context.text)] = resolution.attrs;
  }
}

export async function buildClassTable(
  options: BuildOptions,
): Promise<BuildResult> {
  const cssPath = path.resolve(options.root, options.css);
  const directories = options.sources.map((directory) =>
    path.resolve(options.root, directory),
  );
  const sourceList = sourceFiles(directories);
  const { contexts, universe } = scanSources(sourceList, options.root);
  const root = await compileStyles(cssPath, options.root, universe);
  const variables = collectGlobals(root);
  const hasDark =
    variables.dark.size > 0 || root.toString().includes("light-dark(");
  const themes = {
    light: lookupFor("light", variables.light),
    dark: hasDark ? lookupFor("dark", variables.light, variables.dark) : null,
  };
  const problems = new Map<string, Set<string>>();
  const { groups, seen, silent } = groupRules(root, universe, problems);
  const { tokens, breakpoints } = tokensFor(
    groups,
    contexts,
    themes,
    options.fonts,
    problems,
  );
  const isIgnored = ignoredBy(options.ignore ?? []);
  for (const token of silent) tokens[token] ??= [{ order: 0, attrs: {} }];
  for (const token of universe)
    if (isIgnored(token)) tokens[token] = [{ order: 0, attrs: {} }];
  const table: ClassTable = {
    tokens,
    statics: {},
    breakpoints: [...breakpoints].toSorted((a, b) => a - b),
  };
  const base = baseBorder(root, themes, options.fonts);
  if (base.length > 0) table.base = base;
  addStatics(table, contexts);
  return {
    table,
    warnings: [
      ...new Set(warningsFor(contexts, universe, seen, problems, isIgnored)),
    ],
    files: [cssPath, ...directories, ...sourceList],
    tokens:
      options.tokens === true
        ? await themeTokens(cssPath, options.root, variables, options.fonts)
        : [],
  };
}

function addProblem(
  problems: Map<string, Set<string>>,
  candidate: string,
  problem: string,
): void {
  const set = problems.get(candidate) ?? new Set<string>();
  set.add(problem);
  problems.set(candidate, set);
}
