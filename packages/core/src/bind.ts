import type { AST } from "svelte/compiler";
import MagicString from "magic-string";
import { parse } from "svelte/compiler";
import { rewriteSpecial } from "./special.ts";

type Expression = AST.BindDirective["expression"];
type Rewrite = { event: string; attribute: string; write: string };
type Located = { start: number; end: number };

const BINDABLE = new Set([
  "value",
  "checked",
  "group",
  "indeterminate",
  "files",
  "open",
]);
const PROPERTIES = new Map([
  ["indeterminate", { tag: "input", event: "change" }],
  ["files", { tag: "input", event: "change" }],
  ["open", { tag: "details", event: "toggle" }],
]);
const DIMENSIONS = new Map([
  ["clientWidth", "node.clientWidth"],
  ["clientHeight", "node.clientHeight"],
  ["offsetWidth", "node.offsetWidth"],
  ["offsetHeight", "node.offsetHeight"],
  ["contentRect", "entry.contentRect"],
  ["contentBoxSize", "entry.contentBoxSize"],
  ["borderBoxSize", "entry.borderBoxSize"],
  ["devicePixelContentBoxSize", "entry.devicePixelContentBoxSize"],
]);
const MODIFIERS = new Map([
  ["preventDefault", "event.preventDefault()"],
  ["stopPropagation", "event.stopPropagation()"],
  ["stopImmediatePropagation", "event.stopImmediatePropagation()"],
]);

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
        attribute: `{@attach (node) => { const value = ${read}; const apply = () => { if (node.multiple) { const values = Array.isArray(value) ? value.map(String) : []; for (const option of node.options) option.selected = values.includes(option.value); return; } if (value === undefined) return; const match = [...node.options].find((option) => option.value === String(value)); if (match == null) node.selectedIndex = -1; else match.selected = true; }; const observer = typeof MutationObserver === "function" ? new MutationObserver(apply) : null; observer?.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] }); apply(); return () => { observer?.disconnect(); }; }}`,
        write: write(
          `${current}.multiple ? Array.from(${current}.selectedOptions, (option) => option.value) : ${current}.value`,
        ),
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
  const property = PROPERTIES.get(directive.name);
  if (property != null)
    return element.name === property.tag
      ? {
          event: property.event,
          attribute: `{@attach (node) => { const next = ${read}; if (next != null && node.${directive.name} !== next) node.${directive.name} = next; }}`,
          write: write(`${current}.${directive.name}`),
        }
      : null;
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

function dimensionsAttach(writes: Array<string>): string {
  return `{@attach (node) => { const observer = new ResizeObserver(([entry]) => { ${writes.join("; ")}; }); observer.observe(node); return () => { observer.disconnect(); }; }}`;
}

function directiveHandler(code: string, directive: AST.OnDirective): string {
  const guards: Array<string> = [];
  for (const modifier of directive.modifiers) {
    const call = MODIFIERS.get(modifier);
    if (call != null) guards.push(call);
    else if (modifier === "self")
      guards.unshift("if (event.target !== event.currentTarget) return");
    else if (modifier === "trusted")
      guards.unshift("if (!event.isTrusted) return");
  }
  return [
    ...guards,
    `(${sourceOf(code, directive.expression)})?.call(event.currentTarget, event)`,
  ].join("; ");
}

type Collected = {
  handlers: Map<string, Array<string>>;
  attributes: Array<string>;
  dimensions: Array<string>;
};

function handle(collected: Collected, event: string, write: string): void {
  collected.handlers.set(event, [
    ...(collected.handlers.get(event) ?? []),
    write,
  ]);
}

function hasCollected(
  code: string,
  element: AST.RegularElement,
  attribute: AST.RegularElement["attributes"][number],
  collected: Collected,
): boolean {
  if (attribute.type === "OnDirective") {
    if (attribute.expression != null)
      handle(
        collected,
        `${attribute.name}${attribute.modifiers.includes("capture") ? "capture" : ""}`,
        directiveHandler(code, attribute),
      );
    return true;
  }
  if (attribute.type !== "BindDirective") return false;
  const dimension = DIMENSIONS.get(attribute.name);
  if (dimension != null) {
    collected.dimensions.push(
      accessors(code, attribute.expression).write(dimension),
    );
    return true;
  }
  const rewritten = BINDABLE.has(attribute.name)
    ? rewrite(code, element, attribute)
    : null;
  if (rewritten == null) return false;
  collected.attributes.push(rewritten.attribute);
  handle(collected, rewritten.event, rewritten.write);
  return true;
}

function hasRewrittenElement(
  code: string,
  element: AST.RegularElement,
  out: MagicString,
): boolean {
  const collected: Collected = {
    handlers: new Map(),
    attributes: [],
    dimensions: [],
  };
  let isChanged = false;
  for (const attribute of element.attributes) {
    if (!hasCollected(code, element, attribute, collected)) continue;
    out.remove(attribute.start, attribute.end);
    isChanged = true;
  }
  const { attributes, dimensions, handlers } = collected;
  if (dimensions.length > 0) attributes.push(dimensionsAttach(dimensions));
  for (const [event, writes] of handlers) {
    const existing = attributeOf(element, `on${event}`);
    const body = [...writes];
    if (existing != null) {
      body.push(`${valueSource(code, existing)}?.(event)`);
      out.remove(existing.start, existing.end);
    }
    attributes.push(`on${event}={(event) => { ${body.join("; ")}; }}`);
  }
  if (attributes.length > 0)
    out.appendLeft(
      element.start + 1 + element.name.length,
      ` ${attributes.join(" ")}`,
    );
  return isChanged;
}

const CANDIDATE =
  /bind:|\{@html\s|<svelte:(?:window|document|body|head)|\b(?:transition|in|out|animate|on):/;

export function rewriteBindings(
  code: string,
  filename: string,
): {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
  dropped: Array<string>;
} | null {
  if (!CANDIDATE.test(code)) return null;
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
  const special = rewriteSpecial(code, root, out);
  if (!isChanged && !special.isChanged) return null;
  return {
    code: out.toString(),
    map: out.generateMap({ hires: true, source: filename }),
    dropped: special.dropped,
  };
}
