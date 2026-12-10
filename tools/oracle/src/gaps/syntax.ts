import type { SyntaxNode } from "css-tree";
import { definitionSyntax } from "css-tree";
import { load } from "./shared.ts";

type Definition = { name: string; syntax?: string; for?: Array<string> };
export type WebrefCss = {
  properties: Array<
    Definition & {
      legacyAliasOf?: string;
      longhands?: Array<string>;
      href: string;
    }
  >;
  types: Array<Definition>;
  functions: Array<Definition>;
  selectors: Array<Definition>;
  atrules: Array<Definition & { descriptors?: Array<Definition> }>;
};

export const css = load<WebrefCss>("@webref/css/css.json");

const BASE: Record<string, string> = {
  angle: "10deg",
  "custom-ident": "a",
  "custom-property-name": "--a",
  "dashed-ident": "--a",
  decibel: "1dB",
  dimension: "1px",
  "family-name": "a",
  flex: "1fr",
  frequency: "1Hz",
  "generic-family": "serif",
  "hex-color": "#fff",
  ident: "a",
  identifier: "a",
  integer: "1",
  length: "1px",
  number: "1",
  "opentype-tag": '"liga"',
  percentage: "10%",
  resolution: "1dppx",
  semitones: "1st",
  string: '"a"',
  time: "1s",
  url: 'url("a.png")',
  zero: "0",
};
const DEPTH = 8;
const WIDE = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

const parsed = new Map<string, SyntaxNode | null>();
function parse(syntax: string): SyntaxNode | null {
  if (!parsed.has(syntax)) {
    let node: SyntaxNode | null = null;
    try {
      node = definitionSyntax.parse(syntax);
    } catch {
      node = null;
    }
    parsed.set(syntax, node);
  }
  return parsed.get(syntax) ?? null;
}

function typeSyntax(name: string, property: string): string | undefined {
  const scoped = (list: Array<Definition>): Definition | undefined =>
    list.find(
      (entry) => entry.name === name && entry.for?.includes(property) === true,
    ) ?? list.find((entry) => entry.name === name && entry.syntax != null);
  if (name.endsWith("()")) return scoped(css.functions)?.syntax;
  return (
    scoped(css.types)?.syntax ??
    css.properties.find((entry) => entry.name === name)?.syntax
  );
}

const uses = new Map<string, number>();
for (const property of css.properties) {
  const node = property.syntax == null ? null : parse(property.syntax);
  const seen = new Set<string>();
  const visit = (current: SyntaxNode): void => {
    switch (current.type) {
      case "Type": {
        seen.add(current.name);
        break;
      }
      case "Group": {
        for (const term of current.terms) visit(term);
        break;
      }
      case "Multiplier": {
        visit(current.term);
        break;
      }
      default:
    }
  };
  if (node != null) visit(node);
  for (const name of seen) uses.set(name, (uses.get(name) ?? 0) + 1);
}

function isExpanded(name: string, property: string, depth: number): boolean {
  const syntax = typeSyntax(name, property);
  return syntax != null && depth < 3 && (uses.get(name) ?? 0) <= 2;
}

function label(node: SyntaxNode): string | null {
  if (node.type === "Keyword") return node.name;
  if (node.type === "Type") return `<${node.name}>`;
  if (node.type === "Function") return `${node.name}()`;
  if (node.type === "Property") return `<'${node.name}'>`;
  return null;
}

export function tokens(property: string, syntax: string): Array<string> {
  const found = new Set<string>();
  const visit = (node: SyntaxNode, depth: number): void => {
    if (node.type === "Group") {
      for (const term of node.terms) visit(term, depth);
      return;
    }
    if (node.type === "Multiplier") {
      visit(node.term, depth);
      return;
    }
    if (node.type === "Type" && isExpanded(node.name, property, depth)) {
      const inner = parse(typeSyntax(node.name, property) ?? "");
      if (inner != null) visit(inner, depth + 1);
      return;
    }
    const name = label(node);
    if (name != null && !WIDE.has(name)) found.add(name);
  };
  const root = parse(syntax);
  if (root != null) visit(root, 0);
  return [...found];
}

function join(parts: Array<string>): string {
  let out = "";
  for (const part of parts) {
    if (part === "") continue;
    const isTight =
      out === "" ||
      out.endsWith("(") ||
      part === ")" ||
      part === "," ||
      part.startsWith(",");
    out += isTight ? part : ` ${part}`;
  }
  return out
    .replaceAll(",", ", ")
    .replaceAll(/\(\s*,\s*/g, "(")
    .replaceAll(/(?:,\s*)+\)/g, ")")
    .replaceAll(/,\s*,/g, ",")
    .replaceAll(/ {2,}/g, " ");
}

function numeric(
  name: string,
  opts: { min: number | null; max: number | null } | null,
): string | undefined {
  const base = BASE[name];
  if (base == null || opts == null) return base;
  const unit = base.replace(/^[\d.]+/, "");
  let value = Number(/^[\d.]+/.exec(base)?.[0] ?? 0);
  if (opts.min != null && value < opts.min) value = opts.min;
  if (opts.max != null && value > opts.max) value = opts.max;
  return `${value}${unit}`;
}

function sequence(
  terms: Array<SyntaxNode>,
  wanted: string | null,
  property: string,
  depth: number,
): string | null {
  const isOpens = terms.some(
    (term) => term.type === "Function" && `${term.name}()` === wanted,
  );
  const target = isOpens ? null : wanted;
  const parts: Array<string> = [];
  let isPlaced = target == null;
  for (const term of terms) {
    if (term.type === "Function") {
      parts.push(`${term.name}(`);
      continue;
    }
    const placed = isPlaced ? null : generate(term, target, property, depth);
    if (placed != null) isPlaced = true;
    const part = placed ?? generate(term, null, property, depth);
    if (part == null) return null;
    parts.push(part);
  }
  return isPlaced ? join(parts) : null;
}

function leaf(node: SyntaxNode): string | null {
  switch (node.type) {
    case "Keyword": {
      return node.name;
    }
    case "String": {
      return node.value.replaceAll(/^'|'$/g, "");
    }
    case "Token": {
      return node.value;
    }
    case "Comma": {
      return ",";
    }
    case "Function": {
      return `${node.name}(`;
    }
    case "AtKeyword": {
      return `@${node.name}`;
    }
    default: {
      return null;
    }
  }
}

function inner(
  name: string,
  target: string | null,
  property: string,
  depth: number,
): string | null {
  const syntax = typeSyntax(name, property);
  const node = syntax == null ? null : parse(syntax);
  return node == null ? null : generate(node, target, property, depth + 1);
}

function repeated(
  node: Extract<SyntaxNode, { type: "Multiplier" }>,
  target: string | null,
  property: string,
  depth: number,
): string | null {
  if (target == null && node.min === 0) return "";
  const first = generate(node.term, target, property, depth);
  if (first == null) return null;
  const parts = [first];
  for (let index = 1; index < node.min; index++) {
    const next = generate(node.term, null, property, depth);
    if (next == null) return null;
    parts.push(next);
  }
  return parts.join(node.comma ? ", " : " ");
}

function alternative(
  terms: Array<SyntaxNode>,
  target: string | null,
  property: string,
  depth: number,
): string | null {
  const direct = terms.find((term) => label(term) === target);
  const candidates = direct == null ? terms : [direct];
  for (const term of candidates) {
    const out = generate(term, target, property, depth);
    if (out != null && (target != null || out !== "")) return out;
  }
  return null;
}

function generate(
  node: SyntaxNode,
  wanted: string | null,
  property: string,
  depth: number,
): string | null {
  if (depth > DEPTH) return null;
  const target = label(node) === wanted ? null : wanted;
  switch (node.type) {
    case "Property": {
      return target == null ? inner(node.name, null, node.name, depth) : null;
    }
    case "Type": {
      if (target == null)
        return (
          numeric(node.name, node.opts) ??
          inner(node.name, null, property, depth)
        );
      return isExpanded(node.name, property, 0)
        ? inner(node.name, target, property, depth)
        : null;
    }
    case "Multiplier": {
      return repeated(node, target, property, depth);
    }
    case "Group": {
      return node.combinator === "|" || node.combinator === "||"
        ? alternative(node.terms, target, property, depth)
        : sequence(node.terms, target, property, depth);
    }
    default: {
      return target == null ? leaf(node) : null;
    }
  }
}

export function example(
  property: string,
  syntax: string,
  target: string | null = null,
): string | null {
  const root = parse(syntax);
  if (root == null) return null;
  const out = generate(root, target, property, 0);
  return out == null || out === "" ? null : out.trim();
}
