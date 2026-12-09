import type { AST } from "svelte/compiler";
import { createRequire } from "node:module";
import { parse } from "svelte/compiler";

type Unsupported = { declaration: string; start: number };

export const UNSUPPORTED_CSS =
  "{declaration} is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.";

export const DESCRIPTORS = new Set([
  "font-face",
  "property",
  "counter-style",
  "page",
]);

const native = createRequire(import.meta.url)(
  "../../../crates/node/sveltenative.node",
) as { supports: (name: string, value: string) => boolean };

function isSupported(property: string, value: string): boolean {
  if (property.startsWith("--") || value.includes("var(")) return true;
  return native.supports(
    property.toLowerCase(),
    value.replace(/!\s*important\s*$/i, "").trim(),
  );
}

function* declarations(node: unknown): Generator<AST.CSS.Declaration> {
  if (Array.isArray(node)) {
    for (const child of node) yield* declarations(child);
    return;
  }
  if (node == null || typeof node !== "object") return;
  const { type, name } = node as { type?: unknown; name?: unknown };
  if (type === "Declaration") {
    yield node as AST.CSS.Declaration;
    return;
  }
  if (type === "Atrule" && typeof name === "string" && DESCRIPTORS.has(name))
    return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "prelude" || key === "metadata") continue;
    yield* declarations(value);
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

function* styleAttributes(node: unknown): Generator<AST.Text> {
  if (Array.isArray(node)) {
    for (const child of node) yield* styleAttributes(child);
    return;
  }
  if (node == null || typeof node !== "object") return;
  if ((node as { type?: unknown }).type === "RegularElement")
    yield* styleTexts(node as AST.RegularElement);
  for (const [key, value] of Object.entries(node)) {
    if (key !== "attributes") yield* styleAttributes(value);
  }
}

function unsupportedInline(text: AST.Text): Array<Unsupported> {
  const out: Array<Unsupported> = [];
  let offset = 0;
  for (const part of text.data.split(";")) {
    const colon = part.indexOf(":");
    const property = part.slice(0, Math.max(0, colon)).trim();
    const value = part.slice(colon + 1).trim();
    if (colon > 0 && !isSupported(property, value))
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
  for (const declaration of declarations(root.css)) {
    if (!isSupported(declaration.property, declaration.value))
      out.push({
        declaration: `${declaration.property}: ${declaration.value}`,
        start: declaration.start,
      });
  }
  for (const text of styleAttributes(root.fragment))
    out.push(...unsupportedInline(text));
  return out;
}
