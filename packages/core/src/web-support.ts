import type { AST } from "svelte/compiler";
import { parse, parseCss } from "svelte/compiler";
import { binding } from "#binding";
import { SVG_INTERFACES } from "#dom/svg-interfaces";
import support from "./web-support.json" with { type: "json" };

export type Unsupported = {
  kind: "css" | "html";
  feature: string;
  start: number | undefined;
};
type Scope = "html" | "svg" | "span";
type Scoped = { declaration: AST.CSS.Declaration; scope: Scope };

export const UNSUPPORTED_CSS =
  "{feature} is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.";

export const UNSUPPORTED_HTML =
  "{feature} is not supported on iOS and Android yet, so the native app treats it as unknown, while the web build still supports it.";

export const UNSUPPORTED: ReadonlySet<string> = new Set(support.unsupported);

const SHIPPED: ReadonlySet<string> = new Set(support.properties);

export const DESCRIPTORS = new Set([
  "font-face",
  "font-feature-values",
  "font-palette-values",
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
  const name = property.toLowerCase();
  if (!SHIPPED.has(name) || value.includes("var(")) return true;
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
        kind: "css",
        feature: `${property}: ${value}`,
        start: text.start + offset + part.indexOf(property),
      });
    offset += part.length + 1;
  }
  return out;
}

type Found = { id: string; feature: string; start: number };

function* pseudoFeatures(
  simple: AST.CSS.RelativeSelector["selectors"][number],
): Generator<Found> {
  if (
    simple.type !== "PseudoClassSelector" &&
    simple.type !== "PseudoElementSelector"
  )
    return;
  const args = (simple as { args?: AST.CSS.SelectorList | null }).args;
  const colons = simple.type === "PseudoClassSelector" ? ":" : "::";
  const name = `${colons}${simple.name}${args == null ? "" : "()"}`;
  if (simple.name !== "global")
    yield { id: `selector:${name}`, feature: name, start: simple.start };
  if (args?.type === "SelectorList") yield* selectorFeatures(args);
}

function* selectorFeatures(list: AST.CSS.SelectorList): Generator<Found> {
  const relatives = list.children.flatMap((complex) => complex.children);
  for (const { combinator, selectors } of relatives) {
    if (combinator != null)
      yield {
        id: `selector:${combinator.name}`,
        feature: combinator.name,
        start: combinator.start,
      };
    for (const simple of selectors) yield* pseudoFeatures(simple);
  }
}

function conditionNames(prelude: string): Array<string> {
  const names: Array<string> = [];
  for (const [, inner = ""] of prelude.matchAll(/\(([^()]*)\)/g)) {
    const colon = inner.indexOf(":");
    const parts =
      colon === -1 ? inner.split(/[<>=]+/) : [inner.slice(0, colon)];
    for (const part of parts) {
      const name = part.trim().toLowerCase();
      if (/^-?[a-z][a-z-]*$/.test(name))
        names.push(name.replace(/^(?:min|max)-/, ""));
    }
  }
  return names;
}

function* ruleFeatures(node: unknown): Generator<Found> {
  if (Array.isArray(node)) {
    for (const child of node) yield* ruleFeatures(child);
    return;
  }
  if (node == null || typeof node !== "object") return;
  const { type } = node as { type?: unknown };
  if (type === "Rule") {
    const rule = node as AST.CSS.Rule;
    yield* selectorFeatures(rule.prelude);
    yield* ruleFeatures(rule.block.children);
    return;
  }
  if (type !== "Atrule") {
    if (type === "StyleSheet" || type === "StyleSheetFile")
      yield* ruleFeatures((node as { children: Array<unknown> }).children);
    return;
  }
  const rule = node as AST.CSS.Atrule;
  const name = rule.name.toLowerCase();
  yield { id: `at-rule:@${name}`, feature: `@${name}`, start: rule.start };
  if (name === "media" || name === "container")
    for (const feature of conditionNames(rule.prelude))
      yield {
        id: `${name}-feature:${feature}`,
        feature: `@${name} (${feature})`,
        start: rule.start,
      };
  if (rule.block != null) yield* ruleFeatures(rule.block.children);
}

type Namespace = "html" | "svg" | "mathml";

const NAMESPACES: Record<string, Namespace> = { svg: "svg", math: "mathml" };

function* elementFeature(
  element: AST.RegularElement,
  namespace: Namespace,
): Generator<Found> {
  const { name } = element;
  yield {
    id:
      namespace === "html" ? `element:${name}` : `element:${namespace} ${name}`,
    feature: `<${name}>`,
    start: element.start,
  };
  if (namespace === "html") yield* attributeFeatures(element);
}

function* elementFeatures(
  node: unknown,
  namespace: Namespace = "html",
): Generator<Found> {
  if (Array.isArray(node)) {
    for (const child of node) yield* elementFeatures(child, namespace);
    return;
  }
  if (node == null || typeof node !== "object") return;
  let inside = namespace;
  if ((node as { type?: unknown }).type === "RegularElement") {
    const element = node as AST.RegularElement;
    inside = NAMESPACES[element.name] ?? namespace;
    yield* elementFeature(element, inside);
    if (element.name === "foreignObject") inside = "html";
  }
  for (const [key, value] of Object.entries(node))
    if (key !== "attributes" && key !== "metadata")
      yield* elementFeatures(value, inside);
}

function* attributeFeatures(element: AST.RegularElement): Generator<Found> {
  for (const attribute of element.attributes) {
    if (attribute.type !== "Attribute") continue;
    const name = attribute.name.toLowerCase();
    const feature = `<${element.name} ${name}>`;
    const { value } = attribute;
    const [text] = Array.isArray(value) ? value : [];
    const isStatic =
      Array.isArray(value) && value.length === 1 && text?.type === "Text";
    for (const tag of [element.name, "*"]) {
      yield { id: `attribute:${tag} ${name}`, feature, start: attribute.start };
      if (isStatic)
        yield {
          id: `attribute-value:${tag} ${name}=${text.data.trim().toLowerCase()}`,
          feature: `<${element.name} ${name}="${text.data}">`,
          start: attribute.start,
        };
    }
  }
}

function report(
  kind: Unsupported["kind"],
  found: Iterable<Found>,
): Array<Unsupported> {
  const out: Array<Unsupported> = [];
  for (const { id, feature, start } of found)
    if (UNSUPPORTED.has(id)) out.push({ kind, feature, start });
  return out;
}

export function unsupportedStylesheet(css: string): Array<Unsupported> {
  let sheet: ReturnType<typeof parseCss>;
  try {
    sheet = parseCss(css);
  } catch {
    return [];
  }
  const features = new Set<string>();
  const scoped = [...declarations(sheet)];
  for (const { declaration, scope } of scoped)
    if (!isSupported(declaration.property, declaration.value, scope))
      features.add(`${declaration.property}: ${declaration.value}`);
  const rules = report("css", ruleFeatures(sheet));
  for (const { feature } of rules) features.add(feature);
  return [...features].map((feature) => ({
    kind: "css",
    feature,
    start: undefined,
  }));
}

export function unsupported(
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
        kind: "css",
        feature: `${declaration.property}: ${declaration.value}`,
        start: declaration.start,
      });
  }
  for (const { text, scope, property } of styleAttributes(root.fragment)) {
    if (property == null) out.push(...unsupportedInline(text, scope));
    else if (!isSupported(property, text.data, scope))
      out.push({
        kind: "css",
        feature: `${property}: ${text.data}`,
        start: text.start,
      });
  }
  out.push(
    ...report("css", ruleFeatures(root.css)),
    ...report("html", elementFeatures(root.fragment)),
  );
  return out.toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0));
}
