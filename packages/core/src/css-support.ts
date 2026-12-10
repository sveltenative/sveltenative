import type { AST } from "svelte/compiler";
import { parse } from "svelte/compiler";
import { binding } from "#binding";
import { SVG_INTERFACES } from "#dom/svg-interfaces";

type Unsupported = { declaration: string; start: number };
type Scoped = { declaration: AST.CSS.Declaration; isSvg: boolean };

export const UNSUPPORTED_CSS =
  "{declaration} is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.";

export const DESCRIPTORS = new Set([
  "font-face",
  "property",
  "counter-style",
  "page",
]);

const native = binding as {
  supports: (name: string, value: string) => boolean;
};

const SVG_ONLY = new Set(
  Object.keys(SVG_INTERFACES)
    .filter(
      (name) =>
        !["a", "foreignObject", "script", "style", "title"].includes(name),
    )
    .map((name) => name.toLowerCase()),
);

const SVG_TEXT_ONLY: Record<string, ReadonlyArray<string>> = {
  "writing-mode": ["horizontal-tb", "lr", "lr-tb", "rl", "rl-tb"],
  "-webkit-writing-mode": ["horizontal-tb"],
  "text-orientation": ["mixed"],
  "-webkit-text-orientation": ["vertical-right"],
};

const WIDE_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);

function isSupported(property: string, value: string, isSvg = false): boolean {
  if (property.startsWith("--") || value.includes("var(")) return true;
  const name = property.toLowerCase();
  const plain = value.replace(/!\s*important\s*$/i, "").trim();
  const horizontal = SVG_TEXT_ONLY[name];
  if (horizontal != null && !isSvg) {
    const keyword = plain.toLowerCase();
    if (!horizontal.includes(keyword) && !WIDE_KEYWORDS.has(keyword))
      return false;
  }
  return native.supports(name, plain);
}

function isSvgSubject(
  selector: AST.CSS.RelativeSelector,
  isSvgParent: boolean,
): boolean {
  return selector.selectors.some((simple) => {
    if (simple.type === "TypeSelector")
      return SVG_ONLY.has(simple.name.toLowerCase());
    if (simple.type === "NestingSelector") return isSvgParent;
    if (simple.type === "PseudoClassSelector" && simple.name === "global")
      return simple.args != null && isSvgList(simple.args, isSvgParent);
    return false;
  });
}

function isSvgList(list: AST.CSS.SelectorList, isSvgParent: boolean): boolean {
  return list.children.every((complex) => {
    const subject = complex.children.at(-1);
    return subject != null && isSvgSubject(subject, isSvgParent);
  });
}

function* declarations(node: unknown, isSvg = false): Generator<Scoped> {
  if (Array.isArray(node)) {
    for (const child of node) yield* declarations(child, isSvg);
    return;
  }
  if (node == null || typeof node !== "object") return;
  const { type, name } = node as { type?: unknown; name?: unknown };
  if (type === "Declaration") {
    yield { declaration: node as AST.CSS.Declaration, isSvg };
    return;
  }
  if (type === "Atrule" && typeof name === "string" && DESCRIPTORS.has(name))
    return;
  if (type === "Rule") {
    const rule = node as AST.CSS.Rule;
    yield* declarations(rule.block, isSvgList(rule.prelude, isSvg));
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "prelude" || key === "metadata") continue;
    yield* declarations(value, isSvg);
  }
}

function* styleTexts(element: AST.RegularElement): Generator<AST.Text> {
  for (const attribute of element.attributes) {
    if (
      attribute.type !== "Attribute" ||
      attribute.name !== "style" ||
      !Array.isArray(attribute.value)
    )
      continue;
    for (const part of attribute.value) {
      if (part.type === "Text") yield part;
    }
  }
}

function* styleAttributes(
  node: unknown,
  isSvg = false,
): Generator<{ text: AST.Text; isSvg: boolean }> {
  if (Array.isArray(node)) {
    for (const child of node) yield* styleAttributes(child, isSvg);
    return;
  }
  if (node == null || typeof node !== "object") return;
  let isSvgInside = isSvg;
  if ((node as { type?: unknown }).type === "RegularElement") {
    const element = node as AST.RegularElement;
    const isOwnSvg =
      element.name !== "foreignObject" && (isSvg || element.name === "svg");
    for (const text of styleTexts(element)) yield { text, isSvg: isOwnSvg };
    isSvgInside = isOwnSvg;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== "attributes") yield* styleAttributes(value, isSvgInside);
  }
}

function unsupportedInline(text: AST.Text, isSvg: boolean): Array<Unsupported> {
  const out: Array<Unsupported> = [];
  let offset = 0;
  for (const part of text.data.split(";")) {
    const colon = part.indexOf(":");
    const property = part.slice(0, Math.max(0, colon)).trim();
    const value = part.slice(colon + 1).trim();
    if (colon > 0 && !isSupported(property, value, isSvg))
      out.push({
        declaration: `${property}: ${value}`,
        start: text.start + offset + part.indexOf(property),
      });
    offset += part.length + 1;
  }
  return out;
}

export function unsupportedCss(
  code: string,
  filename: string,
): Array<Unsupported> {
  let root: AST.Root;
  try {
    root = parse(code, { modern: true, filename });
  } catch {
    return [];
  }
  const out: Array<Unsupported> = [];
  for (const { declaration, isSvg } of declarations(root.css)) {
    if (!isSupported(declaration.property, declaration.value, isSvg))
      out.push({
        declaration: `${declaration.property}: ${declaration.value}`,
        start: declaration.start,
      });
  }
  for (const { text, isSvg } of styleAttributes(root.fragment))
    out.push(...unsupportedInline(text, isSvg));
  return out;
}
