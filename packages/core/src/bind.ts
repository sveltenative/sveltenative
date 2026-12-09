import type { AST } from "svelte/compiler";
import MagicString from "magic-string";
import { parse } from "svelte/compiler";

type Expression = AST.BindDirective["expression"];
type Rewrite = { event: string; attribute: string; write: string };
type Located = { start: number; end: number };

const BINDABLE = new Set(["value", "checked", "group"]);

function sourceOf(source: string, node: unknown): string {
  const { start, end } = node as Located;
  return source.slice(start, end);
}

function* regularElements(node: unknown): Generator<AST.RegularElement> {
  if (Array.isArray(node)) {
    for (const child of node) yield* regularElements(child);
    return;
  }
  if (node == null || typeof node !== "object") return;
  if ((node as { type?: unknown }).type === "RegularElement")
    yield node as AST.RegularElement;
  for (const [key, value] of Object.entries(node)) {
    if (key === "attributes" || key === "expression") continue;
    yield* regularElements(value);
  }
}

function attributeOf(
  element: AST.RegularElement,
  name: string,
): AST.Attribute | null {
  for (const attribute of element.attributes) {
    if (attribute.type === "Attribute" && attribute.name === name)
      return attribute;
  }
  return null;
}

function staticText(attribute: AST.Attribute | null): string | null {
  if (attribute == null || !Array.isArray(attribute.value)) return null;
  let out = "";
  for (const part of attribute.value) {
    if (part.type !== "Text") return null;
    out += part.data;
  }
  return out.toLowerCase();
}

function valueSource(source: string, attribute: AST.Attribute | null): string {
  if (attribute == null || attribute.value === true) return "undefined";
  if (Array.isArray(attribute.value)) {
    const text = staticText(attribute);
    if (text != null && attribute.value.length > 0)
      return JSON.stringify(
        attribute.value.map((part) => (part as AST.Text).data).join(""),
      );
    const tag = attribute.value[0];
    if (attribute.value.length === 1 && tag?.type === "ExpressionTag")
      return `(${sourceOf(source, tag.expression)})`;
    return "undefined";
  }
  return `(${sourceOf(source, attribute.value.expression)})`;
}

function accessors(
  source: string,
  expression: Expression,
): { read: string; write: (value: string) => string } {
  if (expression.type === "SequenceExpression") {
    const [getter, setter] = expression.expressions;
    const get = sourceOf(source, getter);
    const set = sourceOf(source, setter);
    return { read: `(${get})()`, write: (value) => `(${set})(${value})` };
  }
  const target = sourceOf(source, expression);
  return { read: target, write: (value) => `${target} = ${value}` };
}

function rewrite(
  source: string,
  element: AST.RegularElement,
  directive: AST.BindDirective,
): Rewrite | null {
  const { read, write } = accessors(source, directive.expression);
  const type = staticText(attributeOf(element, "type")) ?? "text";
  const current = "event.currentTarget";
  if (directive.name === "value") {
    if (element.name === "select")
      return {
        event: "change",
        attribute: `value={${read}}`,
        write: write(`${current}.value`),
      };
    if (element.name !== "input" && element.name !== "textarea") return null;
    const isNumeric = type === "number" || type === "range";
    return {
      event: "input",
      attribute: `value={${read}}`,
      write: write(
        isNumeric
          ? `(${current}.value === "" ? null : Number(${current}.value))`
          : `${current}.value`,
      ),
    };
  }
  if (element.name !== "input") return null;
  if (directive.name === "checked")
    return {
      event: "change",
      attribute: `checked={${read}}`,
      write: write(`${current}.checked`),
    };
  const value = valueSource(source, attributeOf(element, "value"));
  if (type === "radio")
    return {
      event: "change",
      attribute: `checked={${read} === ${value}}`,
      write: write(value),
    };
  if (type === "checkbox")
    return {
      event: "change",
      attribute: `checked={${read}.includes(${value})}`,
      write: write(
        `${current}.checked ? [...${read}, ${value}] : ${read}.filter((item) => item !== ${value})`,
      ),
    };
  return null;
}

function hasRewrittenElement(
  code: string,
  element: AST.RegularElement,
  out: MagicString,
): boolean {
  const handlers = new Map<string, Array<string>>();
  const attributes: Array<string> = [];
  for (const attribute of element.attributes) {
    if (attribute.type !== "BindDirective" || !BINDABLE.has(attribute.name))
      continue;
    const rewritten = rewrite(code, element, attribute);
    if (rewritten == null) continue;
    out.remove(attribute.start, attribute.end);
    attributes.push(rewritten.attribute);
    handlers.set(rewritten.event, [
      ...(handlers.get(rewritten.event) ?? []),
      rewritten.write,
    ]);
  }
  for (const [event, writes] of handlers) {
    const existing = attributeOf(element, `on${event}`);
    const body = [...writes];
    if (existing != null) {
      body.push(`${valueSource(code, existing)}?.(event)`);
      out.remove(existing.start, existing.end);
    }
    attributes.push(`on${event}={(event) => { ${body.join("; ")}; }}`);
  }
  if (attributes.length === 0) return false;
  out.appendLeft(
    element.start + 1 + element.name.length,
    ` ${attributes.join(" ")}`,
  );
  return true;
}

export function rewriteBindings(
  code: string,
  filename: string,
): { code: string; map: ReturnType<MagicString["generateMap"]> } | null {
  if (!code.includes("bind:")) return null;
  let root: AST.Root;
  try {
    root = parse(code, { modern: true, filename });
  } catch {
    return null;
  }
  const out = new MagicString(code);
  let isChanged = false;
  for (const element of regularElements(root.fragment))
    isChanged = hasRewrittenElement(code, element, out) || isChanged;
  if (!isChanged) return null;
  return {
    code: out.toString(),
    map: out.generateMap({ hires: true, source: filename }),
  };
}
