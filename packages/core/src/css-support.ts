import type { AST } from "svelte/compiler";
import { parse } from "svelte/compiler";
import { binding } from "#binding";
import { SVG_INTERFACES } from "#dom/svg-interfaces";

type Unsupported = { declaration: string; start: number };
type Scope = "html" | "svg" | "span";
type Scoped = { declaration: AST.CSS.Declaration; scope: Scope };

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

const SVG_SPANS = new Set(["tspan", "textpath"]);

const SPAN_UNSUPPORTED = new Set(["writing-mode", "-webkit-writing-mode"]);

const WIDE_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);

function isSupported(property: string, value: string, scope: Scope): boolean {
  if (property.startsWith("--") || value.includes("var(")) return true;
  const name = property.toLowerCase();
  const plain = value.replace(/!\s*important\s*$/i, "").trim();
  const keyword = plain.toLowerCase();
  const horizontal = SVG_TEXT_ONLY[name];
  const isWide = WIDE_KEYWORDS.has(keyword);
  if (horizontal != null && scope === "html" && !horizontal.includes(keyword))
    return isWide;
  if (scope === "span" && SPAN_UNSUPPORTED.has(name)) return isWide;
  return native.supports(name, plain);
}

function subjectScope(
  selector: AST.CSS.RelativeSelector,
  parent: Scope,
): Scope {
  const scopes: Set<Scope> = new Set(
    selector.selectors.map((simple) => {
      if (simple.type === "TypeSelector") {
        const name = simple.name.toLowerCase();
        if (SVG_SPANS.has(name)) return "span";
        return SVG_ONLY.has(name) ? "svg" : "html";
      }
      if (simple.type === "NestingSelector") return parent;
      if (simple.type === "PseudoClassSelector" && simple.name === "global")
        return simple.args == null ? "html" : listScope(simple.args, parent);
      return "html";
    }),
  );
  if (scopes.has("span")) return "span";
  return scopes.has("svg") ? "svg" : "html";
}

function listScope(list: AST.CSS.SelectorList, parent: Scope): Scope {
  const scopes = list.children.map((complex) => {
    const subject = complex.children.at(-1);
    return subject == null ? "html" : subjectScope(subject, parent);
  });
  if (scopes.includes("span")) return "span";
  return scopes.every((scope) => scope === "svg") ? "svg" : "html";
}

function* declarations(
  node: unknown,
  scope: Scope = "html",
): Generator<Scoped> {
  if (Array.isArray(node)) {
    for (const child of node) yield* declarations(child, scope);
    return;
  }
  if (node == null || typeof node !== "object") return;
  const { type, name } = node as { type?: unknown; name?: unknown };
  if (type === "Declaration") {
    yield { declaration: node as AST.CSS.Declaration, scope };
    return;
  }
  if (type === "Atrule" && typeof name === "string" && DESCRIPTORS.has(name))
    return;
  if (type === "Rule") {
    const rule = node as AST.CSS.Rule;
    yield* declarations(rule.block, listScope(rule.prelude, scope));
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "prelude" || key === "metadata") continue;
    yield* declarations(value, scope);
  }
}

function* attributeTexts(
  element: AST.RegularElement,
  name: string,
): Generator<AST.Text> {
  for (const attribute of element.attributes) {
    if (
      attribute.type !== "Attribute" ||
      attribute.name.toLowerCase() !== name ||
      !Array.isArray(attribute.value)
    )
      continue;
    for (const part of attribute.value) {
      if (part.type === "Text") yield part;
    }
  }
}

type Styled = { text: AST.Text; scope: Scope; property?: string };

function* elementStyles(
  element: AST.RegularElement,
  isSvg: boolean,
): Generator<Styled> {
  const name = element.name.toLowerCase();
  let scope: Scope = "html";
  if (isSvg) scope = SVG_SPANS.has(name) ? "span" : "svg";
  for (const text of attributeTexts(element, "style")) yield { text, scope };
  if (scope !== "span") return;
  for (const property of SPAN_UNSUPPORTED)
    for (const text of attributeTexts(element, property))
      yield { text, scope, property };
}

function* styleAttributes(node: unknown, isSvg = false): Generator<Styled> {
  if (Array.isArray(node)) {
    for (const child of node) yield* styleAttributes(child, isSvg);
    return;
  }
  if (node == null || typeof node !== "object") return;
  let isSvgInside = isSvg;
  if ((node as { type?: unknown }).type === "RegularElement") {
    const element = node as AST.RegularElement;
    isSvgInside =
      element.name !== "foreignObject" && (isSvg || element.name === "svg");
    yield* elementStyles(element, isSvgInside);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== "attributes") yield* styleAttributes(value, isSvgInside);
  }
}

function unsupportedInline(text: AST.Text, scope: Scope): Array<Unsupported> {
  const out: Array<Unsupported> = [];
  let offset = 0;
  for (const part of text.data.split(";")) {
    const colon = part.indexOf(":");
    const property = part.slice(0, Math.max(0, colon)).trim();
    const value = part.slice(colon + 1).trim();
    if (colon > 0 && !isSupported(property, value, scope))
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
  for (const { declaration, scope } of declarations(root.css)) {
    if (!isSupported(declaration.property, declaration.value, scope))
      out.push({
        declaration: `${declaration.property}: ${declaration.value}`,
        start: declaration.start,
      });
  }
  for (const { text, scope, property } of styleAttributes(root.fragment)) {
    if (property == null) out.push(...unsupportedInline(text, scope));
    else if (!isSupported(property, text.data, scope))
      out.push({ declaration: `${property}: ${text.data}`, start: text.start });
  }
  return out;
}
