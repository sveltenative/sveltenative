import type MagicString from "magic-string";
import type { AST } from "svelte/compiler";

type Located = { start: number; end: number };
type Special = AST.SvelteWindow | AST.SvelteDocument | AST.SvelteBody;
type Binding = { events: Array<string>; read: string };

const TARGETS: Record<Special["type"], string> = {
  SvelteWindow: "window",
  SvelteDocument: "document",
  SvelteBody: "document.body",
};

export const BINDINGS = new Map<string, Binding>(
  Object.entries({
    innerWidth: { events: ["resize"], read: "window.innerWidth" },
    innerHeight: { events: ["resize"], read: "window.innerHeight" },
    outerWidth: { events: ["resize"], read: "window.outerWidth" },
    outerHeight: { events: ["resize"], read: "window.outerHeight" },
    devicePixelRatio: { events: ["resize"], read: "window.devicePixelRatio" },
    scrollX: { events: ["scroll"], read: "window.scrollX" },
    scrollY: { events: ["scroll"], read: "window.scrollY" },
    online: { events: ["online", "offline"], read: "navigator.onLine" },
    activeElement: {
      events: ["focusin", "focusout"],
      read: "document.activeElement",
    },
    visibilityState: {
      events: ["visibilitychange"],
      read: "document.visibilityState",
    },
  }),
);

export type SpecialRewrite = { isChanged: boolean; dropped: Array<string> };

type Node = Located & { type: string };

function located(node: unknown): Located {
  return node as Located;
}

function sourceOf(source: string, node: unknown): string {
  const { start, end } = located(node);
  return source.slice(start, end);
}

function isSpecial(node: Node): node is Special {
  return Object.hasOwn(TARGETS, node.type);
}

function* nodes(node: unknown): Generator<Node> {
  if (Array.isArray(node)) {
    for (const child of node) yield* nodes(child);
    return;
  }
  if (node == null || typeof node !== "object") return;
  const record = node as Node;
  if (typeof record.type === "string") yield record;
  for (const [key, value] of Object.entries(record)) {
    if (key === "expression" || key === "metadata") continue;
    yield* nodes(value);
  }
}

function handlerOf(source: string, attribute: AST.Attribute): string | null {
  const { value } = attribute;
  if (value === true) return null;
  const tag = Array.isArray(value) ? value[0] : value;
  if (tag?.type !== "ExpressionTag") return null;
  return sourceOf(source, tag.expression);
}

function listenerOf(
  source: string,
  target: string,
  attribute: AST.Attribute,
): Array<string> {
  const handler = handlerOf(source, attribute);
  if (handler == null) return [];
  const isCapture = attribute.name.endsWith("capture");
  const type = attribute.name.slice(2, isCapture ? -7 : undefined);
  return [
    `__sn_on(${target}, ${JSON.stringify(type)}, (event) => (${handler})?.(event), { capture: ${isCapture} })`,
  ];
}

function bindingOf(
  source: string,
  target: string,
  directive: AST.BindDirective,
  binding: Binding,
): Array<string> {
  const write = `${sourceOf(source, directive.expression)} = ${binding.read}`;
  return [
    `(${write}, () => {})`,
    ...binding.events.map(
      (type) =>
        `__sn_on(${target}, ${JSON.stringify(type)}, () => { ${write}; })`,
    ),
  ];
}

function listeners(
  source: string,
  node: Special,
  dropped: Array<string>,
): Array<string> {
  const target = TARGETS[node.type];
  const out: Array<string> = [];
  for (const attribute of node.attributes) {
    const binding =
      attribute.type === "BindDirective"
        ? BINDINGS.get(attribute.name)
        : undefined;
    if (attribute.type === "Attribute" && attribute.name.startsWith("on"))
      out.push(...listenerOf(source, target, attribute));
    else if (binding != null && attribute.type === "BindDirective")
      out.push(...bindingOf(source, target, attribute, binding));
    else
      dropped.push(
        `${node.name} ${sourceOf(source, attribute).split("=", 1)[0]}`,
      );
  }
  return out;
}

const COMPONENTS = new Set(["Component", "SvelteComponent", "SvelteSelf"]);

function hasComponentEvents(
  source: string,
  node: AST.Component | AST.SvelteComponent | AST.SvelteSelf,
  out: MagicString,
): boolean {
  const events = new Map<string, Array<string>>();
  for (const attribute of node.attributes) {
    if (attribute.type !== "OnDirective") continue;
    out.remove(attribute.start, attribute.end);
    if (attribute.expression == null) continue;
    events.set(attribute.name, [
      ...(events.get(attribute.name) ?? []),
      sourceOf(source, attribute.expression),
    ]);
  }
  if (events.size === 0) return false;
  const entries = [...events].map(
    ([name, handlers]) =>
      `${JSON.stringify(name)}: ${handlers.length === 1 ? handlers[0] : `[${handlers.join(", ")}]`}`,
  );
  out.appendLeft(
    node.start + 1 + node.name.length,
    ` {...{ $$events: { ${entries.join(", ")} } }}`,
  );
  return true;
}

export const NO_NATIVE_EFFECT = "{feature} has no effect on native platforms";

export const TRANSITION_MARKER = "__sn_transition";
export const ANIMATE_MARKER = "__sn_animate";

function motionMarker(
  source: string,
  node: AST.TransitionDirective | AST.AnimateDirective,
): string {
  const params =
    node.expression == null
      ? "null"
      : `() => (${sourceOf(source, node.expression)})`;
  if (node.type === "AnimateDirective")
    return `{@attach ${ANIMATE_MARKER}(() => ${node.name}, ${params})}`;
  const flags =
    (node.intro ? 1 : 0) +
    (node.outro ? 2 : 0) +
    (node.modifiers.includes("global") ? 4 : 0);
  return `{@attach ${TRANSITION_MARKER}(${flags}, () => ${node.name}, ${params})}`;
}

export const HEAD_NO_OPS = new Set(["meta", "link"]);

function titleOf(source: string, element: AST.TitleElement): string {
  const parts = element.fragment.nodes.map((child) =>
    child.type === "Text"
      ? JSON.stringify(child.data)
      : child.type === "ExpressionTag"
        ? `((${sourceOf(source, child.expression)}) ?? "")`
        : '""',
  );
  return `{#if ((document.title = [${parts.join(", ")}].join("")), false)}{/if}`;
}

function unwrapHead(
  source: string,
  node: AST.SvelteHead,
  out: MagicString,
  dropped: Array<string>,
): void {
  const { nodes: children } = node.fragment;
  if (children.length === 0) {
    out.remove(node.start, node.end);
    return;
  }
  out.remove(node.start, located(children[0]).start);
  out.remove(located(children.at(-1)).end, node.end);
  for (const child of nodes(children)) {
    switch (child.type) {
      case "HtmlTag": {
        out.remove(child.start, child.end);
        dropped.push("<svelte:head> {@html}");
        break;
      }
      case "TitleElement": {
        out.overwrite(
          child.start,
          child.end,
          titleOf(source, child as AST.TitleElement),
        );
        break;
      }
      case "RegularElement": {
        const { name } = child as AST.RegularElement;
        if (!HEAD_NO_OPS.has(name)) dropped.push(`<svelte:head> <${name}>`);
        break;
      }
      default:
    }
  }
}

function isInside(heads: Array<AST.SvelteHead>, tag: AST.HtmlTag): boolean {
  return heads.some((head) => head.start < tag.start && tag.end < head.end);
}

function rewriteHtml(
  source: string,
  tag: AST.HtmlTag,
  out: MagicString,
  imports: Array<string>,
): void {
  out.overwrite(
    tag.start,
    tag.end,
    `<SN__Html html={${sourceOf(source, tag.expression)}} />`,
  );
  const line =
    'import { Html as SN__Html } from "@sveltenative/core/internal/html";';
  if (!imports.includes(line)) imports.unshift(line);
}

export function rewriteSpecial(
  source: string,
  root: AST.Root,
  out: MagicString,
): SpecialRewrite {
  const dropped: Array<string> = [];
  const calls: Array<string> = [];
  const imports: Array<string> = [];
  const heads: Array<AST.SvelteHead> = [];
  let isChanged = false;
  for (const node of nodes(root.fragment)) {
    if (isSpecial(node)) {
      calls.push(...listeners(source, node, dropped));
      out.remove(node.start, node.end);
      isChanged = true;
      continue;
    }
    if (COMPONENTS.has(node.type)) {
      isChanged =
        hasComponentEvents(
          source,
          node as AST.Component | AST.SvelteComponent | AST.SvelteSelf,
          out,
        ) || isChanged;
      continue;
    }
    switch (node.type) {
      case "SvelteHead": {
        heads.push(node as AST.SvelteHead);
        unwrapHead(source, node as AST.SvelteHead, out, dropped);
        isChanged = true;
        break;
      }
      case "HtmlTag": {
        if (!isInside(heads, node as AST.HtmlTag)) {
          rewriteHtml(source, node as AST.HtmlTag, out, imports);
          isChanged = true;
        }
        break;
      }
      case "TransitionDirective":
      case "AnimateDirective": {
        out.overwrite(
          node.start,
          node.end,
          motionMarker(
            source,
            node as AST.TransitionDirective | AST.AnimateDirective,
          ),
        );
        isChanged = true;
        break;
      }
      default:
    }
  }
  if (calls.length > 0)
    imports.push(
      'import { on as __sn_on } from "svelte/events";',
      'import { onMount as __sn_onMount } from "svelte";',
      `__sn_onMount(() => { const offs = [${calls.join(", ")}]; return () => { for (const off of offs) off(); }; });`,
    );
  if (imports.length === 0) return { isChanged, dropped };
  const setup = imports.join("\n");
  if (root.instance == null) out.prepend(`<script>\n${setup}\n</script>\n`);
  else out.appendLeft(located(root.instance.content).end, `\n${setup}\n`);
  return { isChanged, dropped };
}
