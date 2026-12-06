import type { AST, PreprocessorGroup } from "svelte/compiler";
import MagicString from "magic-string";
import { parse } from "svelte/compiler";
import type { Platform } from "./platform.ts";
import { isNative, warnOnce } from "./dev.ts";
import {
  bindings,
  elements,
  modifiers,
  sharedBindings,
  typedBindings,
} from "./known.ts";
import { lazyScrollers } from "./lazy.ts";
import { placeExecution, signalsModule } from "./placement.ts";
import { checkPlatformElements } from "./platform.ts";

type Span = { start: number; end: number };
type Expression = Span & { type: string; expressions?: Array<Span> };
type Part = Span & { type: string; data?: string };
type Directive = Span & {
  type: string;
  name: string;
  expression: Expression | null;
  modifiers?: Array<string>;
  intro?: boolean;
  outro?: boolean;
  value?: true | Part | Array<Part>;
};
type Element = Span & {
  type: string;
  name: string;
  attributes: Array<Directive>;
};
type Node = Span & { type: string };

const bindHelper = "__sveltenativeBind";
const groupHelper = "__sveltenativeGroup";
const groupCheckedHelper = "__sveltenativeIsCheckedIn";
const motionHelper = "__sveltenativeMotion";
const transitionHelper = "__sveltenativeTransition";
const windowHelper = "SvelteNativeWindow";
const htmlHelper = "SvelteNativeHtml";
const windowEvents = new Set(["onresize", "onkeydown", "onkeyup"]);
const windowBindings = new Set([
  "innerWidth",
  "innerHeight",
  "online",
  "devicePixelRatio",
]);
const parameter = "__sveltenativeValue";
const typeWrappers = new Set([
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
]);
const transitions = new Set(["fade", "fly", "scale", "slide", "blur"]);
const svgAttributes = new Map(
  [
    "attributeName",
    "attributeType",
    "baseFrequency",
    "baseProfile",
    "calcMode",
    "clipPathUnits",
    "diffuseConstant",
    "edgeMode",
    "filterUnits",
    "glyphRef",
    "gradientTransform",
    "gradientUnits",
    "kernelMatrix",
    "kernelUnitLength",
    "keyPoints",
    "keySplines",
    "keyTimes",
    "lengthAdjust",
    "limitingConeAngle",
    "markerHeight",
    "markerUnits",
    "markerWidth",
    "maskContentUnits",
    "maskUnits",
    "numOctaves",
    "pathLength",
    "patternContentUnits",
    "patternTransform",
    "patternUnits",
    "pointsAtX",
    "pointsAtY",
    "pointsAtZ",
    "preserveAlpha",
    "preserveAspectRatio",
    "primitiveUnits",
    "refX",
    "refY",
    "repeatCount",
    "repeatDur",
    "requiredExtensions",
    "requiredFeatures",
    "specularConstant",
    "specularExponent",
    "spreadMethod",
    "startOffset",
    "stdDeviation",
    "stitchTiles",
    "surfaceScale",
    "systemLanguage",
    "tableValues",
    "targetX",
    "targetY",
    "textLength",
    "viewBox",
    "viewTarget",
    "xChannelSelector",
    "yChannelSelector",
    "zoomAndPan",
  ].map((name) => [name.toLowerCase(), name]),
);
const triggers = [
  "bind:",
  "transition:",
  "in:",
  "out:",
  "animate:",
  "@html",
  "svelte:window",
  "svelte:document",
  "svelte:head",
  "svelte:body",
  "<svg",
  "namespace=",
  "overflow",
  signalsModule,
];

const unsupported: Readonly<Record<string, string>> = {
  SvelteDocument:
    "<svelte:document> needs the DOM. For app lifecycle events, such as the app going to the background, use onActive, onInactive, and onBackground from @sveltenative/core/app.",
  SvelteBody:
    "<svelte:body> needs the DOM. Put onclick or another handler on an element instead.",
};

function isNode(value: unknown): value is Node {
  return (
    value != null &&
    typeof value === "object" &&
    "type" in value &&
    typeof value.type === "string" &&
    "start" in value
  );
}

function isElement(node: Node): node is Element {
  return node.type === "RegularElement" && "attributes" in node;
}

function isBindable(node: Node): node is Element {
  return (
    (node.type === "RegularElement" || node.type === "SvelteElement") &&
    "attributes" in node
  );
}

function visit(
  value: unknown,
  ancestors: Array<Node>,
  each: (node: Node, ancestors: Array<Node>) => void,
): void {
  if (value == null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const child of value) visit(child, ancestors, each);
    return;
  }
  const inside = isNode(value) ? [...ancestors, value] : ancestors;
  if (isNode(value)) each(value, ancestors);
  for (const [key, child] of Object.entries(value)) {
    if (key !== "loc" && key !== "name_loc" && key !== "metadata")
      visit(child, inside, each);
  }
}

function position(content: string, offset: number): string {
  const before = content.slice(0, offset).split("\n");
  return `${before.length}:${(before.at(-1)?.length ?? 0) + 1}`;
}

function fail(
  content: string,
  filename: string | undefined,
  offset: number,
  message: string,
): never {
  throw new Error(
    `${filename ?? "<unknown>"}:${position(content, offset)}: ${message}`,
  );
}

const motionModules = new Set<unknown>(["svelte/transition", "svelte/animate"]);

function imports(root: AST.Root): Map<string, string> {
  const statements = [root.instance, root.module].flatMap(
    (script) => script?.content.body ?? [],
  );
  const found = new Map<string, string>();
  for (const statement of statements) {
    if (
      statement.type !== "ImportDeclaration" ||
      !motionModules.has(statement.source.value)
    )
      continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type !== "ImportSpecifier") continue;
      const { imported } = specifier;
      found.set(
        specifier.local.name,
        imported.type === "Identifier" ? imported.name : String(imported.value),
      );
    }
  }
  return found;
}

function field(value: unknown, key: string): unknown {
  return value != null && typeof value === "object"
    ? Reflect.get(value, key)
    : undefined;
}

function accessors(
  content: string,
  filename: string | undefined,
  directive: Directive,
): { get: string; set: string } {
  const { expression } = directive;
  const text = (span: Span): string => content.slice(span.start, span.end);
  const message = `bind:${directive.name} takes a variable, a property, or a getter and a setter, as in bind:${directive.name}={get, set}.`;
  if (expression?.type === "SequenceExpression") {
    const [get, set, ...rest] = expression.expressions ?? [];
    if (get == null || set == null || rest.length > 0)
      fail(content, filename, directive.start, message);
    return { get: `(${text(get)})()`, set: `(${text(set)})` };
  }
  let inner: unknown = expression;
  while (typeWrappers.has(String(field(inner, "type"))))
    inner = field(inner, "expression");
  const type = field(inner, "type");
  const start = field(inner, "start");
  const end = field(inner, "end");
  if (
    expression == null ||
    typeof start !== "number" ||
    typeof end !== "number" ||
    (type !== "Identifier" && type !== "MemberExpression")
  )
    fail(content, filename, directive.start, message);
  const target = content.slice(start, end);
  return {
    get: text(expression),
    set: `(${parameter}) => {${target} = ${parameter};}`,
  };
}

type Groups = {
  names: Map<string, string>;
  indexes: Map<Node, string>;
  declarations: Array<string>;
};

function items(value: unknown): Array<unknown> {
  return Array.isArray(value) ? value : [];
}

function patternNames(pattern: unknown, found: Set<string>): Set<string> {
  switch (field(pattern, "type")) {
    case "Identifier": {
      const name = field(pattern, "name");
      if (typeof name === "string") found.add(name);
      break;
    }
    case "ObjectPattern": {
      const properties = items(field(pattern, "properties"));
      for (const property of properties)
        patternNames(
          field(property, "type") === "RestElement"
            ? property
            : field(property, "value"),
          found,
        );
      break;
    }
    case "ArrayPattern": {
      const elements = items(field(pattern, "elements"));
      for (const element of elements) patternNames(element, found);
      break;
    }
    case "AssignmentPattern": {
      patternNames(field(pattern, "left"), found);
      break;
    }
    case "RestElement": {
      patternNames(field(pattern, "argument"), found);
      break;
    }
  }
  return found;
}

function referencedNames(node: unknown, found: Set<string>): Set<string> {
  if (node == null || typeof node !== "object") return found;
  if (Array.isArray(node)) {
    for (const item of node) referencedNames(item, found);
    return found;
  }
  const type = field(node, "type");
  const name = field(node, "name");
  if (type === "Identifier" && typeof name === "string") {
    found.add(name);
    return found;
  }
  if (type === "MemberExpression") {
    referencedNames(field(node, "object"), found);
    if (field(node, "computed") === true)
      referencedNames(field(node, "property"), found);
    return found;
  }
  for (const [key, value] of Object.entries(node))
    if (key !== "loc" && key !== "metadata") referencedNames(value, found);
  return found;
}

function eachIndex(code: MagicString, block: Node, groups: Groups): string {
  const declared = field(block, "index");
  if (typeof declared === "string") return declared;
  const known = groups.indexes.get(block);
  if (known != null) return known;
  const name = `__sveltenativeIndex${groups.indexes.size}`;
  const end = field(field(block, "context"), "end");
  if (typeof end === "number") code.appendLeft(end, `, ${name}`);
  groups.indexes.set(block, name);
  return name;
}

function partsValue(content: string, parts: Array<Part>): string {
  const pieces = parts.map((part) => {
    const span = field(part, "expression");
    const start = field(span, "start");
    const end = field(span, "end");
    return typeof start === "number" && typeof end === "number"
      ? `\${${content.slice(start, end)}}`
      : (part.data ?? "").replaceAll(/[`\\$]/g, (match) => `\\${match}`);
  });
  return `\`${pieces.join("")}\``;
}

function attributeValue(content: string, attribute: Directive): string {
  const { value } = attribute;
  if (value == null || value === true) return '""';
  const parts = Array.isArray(value) ? value : [value];
  const [only] = parts;
  if (only == null || parts.length !== 1) return partsValue(content, parts);
  if (only.type === "Text") return JSON.stringify(only.data ?? "");
  const span = field(only, "expression");
  const start = field(span, "start");
  const end = field(span, "end");
  return typeof start === "number" && typeof end === "number"
    ? `(${content.slice(start, end)})`
    : partsValue(content, parts);
}

function groupValue(
  content: string,
  code: MagicString,
  element: Element,
): string {
  const parts: Array<string> = [];
  let explicit: string | undefined;
  let hasSpread = false;
  for (const attribute of element.attributes) {
    if (attribute.type === "SpreadAttribute" && attribute.expression != null) {
      hasSpread = true;
      parts.push(
        `...(${content.slice(attribute.expression.start, attribute.expression.end)})`,
      );
    } else if (attribute.type === "Attribute" && attribute.name === "value") {
      explicit = attributeValue(content, attribute);
      parts.push(`value: ${explicit}`);
      code.overwrite(
        attribute.start,
        attribute.end,
        `value={String(${explicit} ?? "")}`,
      );
    }
  }
  if (!hasSpread) return explicit ?? '"on"';
  return `(({ ${parts.join(", ")} }).value ?? "on")`;
}

function rewriteGroup(
  { content, filename, code }: Pick<Rewrite, "content" | "filename" | "code">,
  element: Element,
  directive: Directive,
  ancestors: Array<Node>,
  groups: Groups,
): void {
  const type = staticType(element);
  if (element.name !== "input" || (type !== "checkbox" && type !== "radio"))
    fail(
      content,
      filename,
      directive.start,
      'bind:group works on an <input> with type="checkbox" or type="radio".',
    );
  const { get, set } = accessors(content, filename, directive);
  const used = referencedNames(directive.expression, new Set());
  const blocks = ancestors.filter((node) => {
    if (node.type !== "EachBlock") return false;
    const names = patternNames(field(node, "context"), new Set());
    const index = field(node, "index");
    if (typeof index === "string") names.add(index);
    for (const name of names) if (used.has(name)) return true;
    return false;
  });
  const indexes = blocks.map((block) => eachIndex(code, block, groups));
  const expression = directive.expression ?? directive;
  const key = `${content.slice(expression.start, expression.end)}@${blocks.map((block) => block.start).join(",")}`;
  let name = groups.names.get(key);
  if (name == null) {
    name = `__sveltenativeGroup${groups.names.size}`;
    groups.names.set(key, name);
    groups.declarations.push(`const ${name} = new Map();`);
  }
  const value = groupValue(content, code, element);
  const kind = JSON.stringify(type);
  code.overwrite(
    directive.start,
    directive.end,
    `checked={${groupCheckedHelper}(${kind}, ${get}, ${value})} {@attach ${groupHelper}(${name}, [${indexes.join(", ")}], () => ${value}, () => ${get}, ${set}, ${kind})}`,
  );
}

function rewriteBinding(
  content: string,
  filename: string | undefined,
  code: MagicString,
  element: Element,
  directive: Directive,
): void {
  const isNativeElement = isNative(element.name);
  const table = isNativeElement
    ? {
        [directive.name]: sharedBindings[directive.name] ?? {
          [`${directive.name}change`]: null,
        },
      }
    : {
        ...(typedBindings[element.name]?.[staticType(element) ?? "text"] ??
          bindings[element.name]),
        ...(elements[element.name] != null && sharedBindings),
      };
  const events = table[directive.name];
  if (events == null) {
    const supported = Object.keys(table).map((name) => `bind:${name}`);
    fail(
      content,
      filename,
      directive.start,
      supported.length === 0
        ? `<${element.name}> has no bindable attributes, so bind:${directive.name} doesn't work on it.`
        : `<${element.name}> supports ${new Intl.ListFormat("en", { type: "disjunction" }).format(supported)}, not bind:${directive.name}.`,
    );
  }
  const { get, set } = accessors(content, filename, directive);
  const attach = `{@attach ${bindHelper}(${JSON.stringify(directive.name)}, ${set}${element.name === "select" && directive.name === "value" ? `, () => ${get}` : ""})}`;
  const isAttribute =
    isNativeElement ||
    elements[element.name]?.includes(directive.name) === true ||
    modifiers.has(directive.name);
  if (isAttribute) {
    code.overwrite(
      directive.start,
      directive.end,
      `${directive.name}={${get}} ${attach}`,
    );
  } else {
    code.overwrite(directive.start, directive.end, attach);
    code.prependLeft(element.start, `{#if ${get}}`);
    code.appendRight(element.end, "{/if}");
  }
}

function rewriteBind(
  rewrite: Rewrite,
  {
    node,
    directive,
    ancestors,
  }: { node: Element; directive: Directive; ancestors: Array<Node> },
  groups: Groups,
  helpers: Set<string>,
): void {
  if (directive.name !== "group") {
    helpers.add(bindHelper);
    rewriteBinding(
      rewrite.content,
      rewrite.filename,
      rewrite.code,
      node,
      directive,
    );
    return;
  }
  helpers.add(groupHelper);
  helpers.add(groupCheckedHelper);
  rewriteGroup(rewrite, node, directive, ancestors, groups);
}

function rewriteWindow(
  content: string,
  filename: string | undefined,
  code: MagicString,
  element: Element,
): void {
  for (const attribute of element.attributes) {
    const isSupported =
      attribute.type === "BindDirective"
        ? windowBindings.has(attribute.name)
        : attribute.type === "Attribute" && windowEvents.has(attribute.name);
    if (isSupported) continue;
    const name =
      attribute.type === "SpreadAttribute"
        ? "a spread"
        : (content.slice(attribute.start, attribute.end).split("=", 1)[0] ??
          "");
    const hint = name.toLowerCase().includes("scroll")
      ? " For scrolling, use onscrollend or bind:scrollid on a scrolling div or sn-list."
      : "";
    fail(
      content,
      filename,
      attribute.start,
      `<svelte:window> supports onresize, onkeydown, onkeyup, bind:innerWidth, bind:innerHeight, bind:online, and bind:devicePixelRatio, not ${name}.${hint}`,
    );
  }
  const tag = "<svelte:window";
  const closing = "</svelte:window>";
  code.overwrite(element.start, element.start + tag.length, `<${windowHelper}`);
  if (content.slice(element.end - closing.length, element.end) === closing)
    code.overwrite(
      element.end - closing.length,
      element.end,
      `</${windowHelper}>`,
    );
}

function isSvg(ancestors: Array<Node>, isSvgRoot: boolean): boolean {
  for (const ancestor of ancestors.toReversed()) {
    if (!isElement(ancestor)) continue;
    if (ancestor.name === "svg") return true;
    if (ancestor.name === "foreignObject") return false;
  }
  return isSvgRoot;
}

function fixSvgCasing(
  code: MagicString,
  node: Node,
  ancestors: Array<Node>,
  isSvgRoot: boolean,
): void {
  if (!isElement(node)) return;
  if (node.name !== "svg" && !isSvg(ancestors, isSvgRoot)) return;
  for (const attribute of node.attributes) {
    if (attribute.type !== "Attribute") continue;
    const name = svgAttributes.get(attribute.name.toLowerCase());
    if (name != null && name !== attribute.name)
      code.overwrite(attribute.start, attribute.start + name.length, name);
  }
}

const namespacedAttribute = /^(?:ios|android):[a-z]/;

function keepNamespaced(code: MagicString, node: Node): void {
  if (!isElement(node)) return;
  let isNamespaced = false;
  for (const attribute of node.attributes) {
    if (
      attribute.type !== "Attribute" ||
      !namespacedAttribute.test(attribute.name)
    )
      continue;
    isNamespaced = true;
    if (attribute.value === true) code.appendLeft(attribute.end, "={true}");
  }
  if (isNamespaced)
    code.prependLeft(
      node.start,
      "<!-- svelte-ignore attribute_illegal_colon -->",
    );
}

function removeHead(
  content: string,
  filename: string | undefined,
  code: MagicString,
  head: Node,
): void {
  code.remove(head.start, head.end);
  if (filename == null || /(?:^|\/)node_modules\//.test(filename)) return;
  warnOnce(
    `svelte:head ${filename}`,
    `${filename}:${position(content, head.start)}: <svelte:head> renders nothing in a native app. To set a screen's title, use <sn-screen title> or useScreen() from @sveltenative/core/kit.`,
  );
}

function staticType(element: Element): string | undefined {
  for (const attribute of element.attributes) {
    if (attribute.type !== "Attribute" || attribute.name !== "type") continue;
    if (attribute.value === true) return "";
    if (!Array.isArray(attribute.value) || attribute.value.length !== 1)
      return undefined;
    const [part] = attribute.value;
    return part?.type === "Text" ? part.data : undefined;
  }
  return undefined;
}

function hasAttribute(element: Element, name: string): boolean {
  return element.attributes.some(
    (attribute) => attribute.type === "Attribute" && attribute.name === name,
  );
}

const boundaries = new Set([
  "Component",
  "SvelteComponent",
  "SvelteElement",
  "SnippetBlock",
]);

function surrounding(ancestors: Array<Node>): Element | undefined {
  const index = ancestors.findLastIndex((node) => node.type === "EachBlock");
  for (const node of ancestors.slice(0, index).toReversed()) {
    if (isElement(node))
      return Object.hasOwn(elements, node.name) ? node : undefined;
    if (boundaries.has(node.type)) return undefined;
  }
  return undefined;
}

type Rewrite = {
  content: string;
  filename: string | undefined;
  code: MagicString;
  imported: Map<string, string>;
  animated: Set<Element>;
  helpers: Set<string>;
};

function motionCall(
  { content, imported }: Rewrite,
  directive: Directive,
  field: string,
): string {
  const kind = imported.get(directive.name) ?? "";
  const params =
    directive.expression == null
      ? "undefined"
      : content.slice(directive.expression.start, directive.expression.end);
  return `{${motionHelper}(${JSON.stringify(kind)}, ${params}).${field}}`;
}

function rewriteAnimation(
  rewrite: Rewrite,
  directive: Directive,
  ancestors: Array<Node>,
): void {
  const { content, filename, code, imported, animated } = rewrite;
  if (imported.get(directive.name) !== "flip")
    fail(
      content,
      filename,
      directive.start,
      `animate:${directive.name} has no native equivalent. Use flip from svelte/animate, or set animated on the element around the {#each} block.`,
    );
  const parent = surrounding(ancestors);
  if (parent == null)
    fail(
      content,
      filename,
      directive.start,
      "animate:flip needs an element around its {#each} block, such as a div or a list. The element animates the reordering in place.",
    );
  code.remove(directive.start, directive.end);
  if (animated.has(parent)) return;
  animated.add(parent);
  const additions = [
    hasAttribute(parent, "animated") ? "" : " animated",
    hasAttribute(parent, "animation")
      ? ""
      : ` animation=${motionCall(rewrite, directive, "animation")}`,
  ].join("");
  code.appendLeft(parent.start + 1 + parent.name.length, additions);
}

const directives = { in: "in", out: "out", both: "transition" } as const;

function directionOf(directive: Directive): keyof typeof directives {
  if (directive.intro !== true) return "out";
  return directive.outro === true ? "both" : "in";
}

function rewriteTransition(
  rewrite: Rewrite,
  element: Element,
  directive: Directive,
  isFirst: boolean,
): void {
  const { content, filename, code, imported, helpers } = rewrite;
  const direction = directionOf(directive);
  const kind = imported.get(directive.name);
  if (kind == null) {
    helpers.add(transitionHelper);
    const params =
      directive.expression == null
        ? ""
        : `, () => (${content.slice(directive.expression.start, directive.expression.end)})`;
    const isGlobal = directive.modifiers?.includes("global") === true;
    code.overwrite(
      directive.start,
      directive.end,
      `{@attach ${transitionHelper}(${JSON.stringify(direction)}, ${isGlobal}, () => (${directive.name})${params})}`,
    );
    return;
  }
  const attribute = directives[direction];
  if (!Object.hasOwn(elements, element.name) || !transitions.has(kind))
    fail(
      content,
      filename,
      directive.start,
      transitions.has(kind)
        ? `${attribute}:${directive.name} becomes a native transition only on an element such as div. Svelte's own version reads getComputedStyle, which native apps don't have. Move the directive onto such an element, or set the transition attribute, which takes opacity, scale, slide, blur, move, and push.`
        : `${attribute}:${directive.name} has no native equivalent, and Svelte's own version reads getComputedStyle, which native apps don't have. Use fade, fly, scale, slide, or blur from svelte/transition, a transition function of your own, or the transition attribute, which takes opacity, scale, slide, blur, move, and push.`,
    );
  helpers.add(motionHelper);
  const timing =
    isFirst && !hasAttribute(element, "animation")
      ? ` animation=${motionCall(rewrite, directive, "animation")}`
      : "";
  code.overwrite(
    directive.start,
    directive.end,
    `${attribute}=${motionCall(rewrite, directive, "transition")}${timing}`,
  );
}

function rewriteDirectives(
  rewrite: Rewrite,
  node: Element,
  ancestors: Array<Node>,
  groups: Groups,
): void {
  let isFirst = true;
  for (const directive of node.attributes)
    switch (directive.type) {
      case "BindDirective": {
        if (directive.name === "this") break;
        rewriteBind(
          rewrite,
          { node, directive, ancestors },
          groups,
          rewrite.helpers,
        );
        break;
      }
      case "AnimateDirective": {
        rewrite.helpers.add(motionHelper);
        rewriteAnimation(rewrite, directive, ancestors);
        break;
      }
      case "TransitionDirective": {
        rewriteTransition(rewrite, node, directive, isFirst);
        if (rewrite.imported.has(directive.name)) isFirst = false;
        break;
      }
    }
}

function htmlTag(expression: string, schemes: ReadonlyArray<string>): string {
  const attribute =
    schemes.length > 0 ? ` schemes={${JSON.stringify(schemes)}}` : "";
  return `<${htmlHelper} html={${expression}}${attribute} />`;
}

const handlerPlaceholder = "{handler}";
const legacyPattern =
  /export\s+(?:let|var)\b|\$:|<slot\b|\$\$(?:props|restProps|slots)\b|\bslot=|\blet:|<svelte:(?:fragment|component|self|options)\b|\b(?:beforeUpdate|afterUpdate|createEventDispatcher)\b|\bon:\w/;
const beforeUpdateFix =
  "Use $effect.pre in place of beforeUpdate and $effect in place of afterUpdate.";
const propsFix = "Read props with let { ...props } = $props().";
const legacyTags: Readonly<Record<string, readonly [string, string]>> = {
  SlotElement: [
    "<slot>",
    "Take a children prop, or another snippet prop, and render it with {@render children?.()}.",
  ],
  SvelteFragment: [
    "<svelte:fragment>",
    "Write {#snippet name()}...{/snippet} inside the component instead.",
  ],
  SvelteComponent: [
    "<svelte:component>",
    "Write <Component /> with the component in a variable; components are dynamic in runes mode.",
  ],
  SvelteSelf: [
    "<svelte:self>",
    "Import the component into its own file and render it by name.",
  ],
};
const legacyIdentifiers: Readonly<Record<string, string>> = {
  $$props: propsFix,
  $$restProps: propsFix,
  $$slots: "Check the snippet prop itself, such as {#if children}.",
};
const legacyImports: Readonly<Record<string, string>> = {
  beforeUpdate: beforeUpdateFix,
  afterUpdate: beforeUpdateFix,
  createEventDispatcher:
    "Take a callback prop such as onselect and call it instead of dispatching an event.",
};
const componentTypes = new Set(["Component", "SvelteComponent", "SvelteSelf"]);

type Reject = (offset: number, construct: string, fix: string) => never;

function startOf(node: object): number {
  return "start" in node && typeof node.start === "number" ? node.start : 0;
}

function rejectLegacyScript(root: AST.Root, reject: Reject): void {
  const body = root.instance?.content.body ?? [];
  for (const statement of body) {
    if (
      statement.type === "ExportNamedDeclaration" &&
      statement.declaration?.type === "VariableDeclaration" &&
      statement.declaration.kind !== "const"
    )
      reject(
        startOf(statement),
        "`export let`",
        "Declare props with let { name } = $props().",
      );
    else if (
      statement.type === "LabeledStatement" &&
      statement.label.name === "$"
    )
      reject(
        startOf(statement),
        "`$:`",
        "Use $derived for a value computed from other state, and $effect for code that runs when that state changes.",
      );
  }
}

function rejectLegacyImports(root: AST.Root, reject: Reject): void {
  const statements = [root.instance, root.module].flatMap(
    (script) => script?.content.body ?? [],
  );
  for (const statement of statements) {
    if (
      statement.type !== "ImportDeclaration" ||
      statement.source.value !== "svelte"
    )
      continue;
    for (const specifier of statement.specifiers) {
      if (
        specifier.type !== "ImportSpecifier" ||
        specifier.imported.type !== "Identifier"
      )
        continue;
      const fix = legacyImports[specifier.imported.name];
      if (fix != null) reject(startOf(specifier), specifier.imported.name, fix);
    }
  }
}

function rejectLegacyAttributes(
  content: string,
  node: Node,
  parent: Node | undefined,
  reject: Reject,
): void {
  if (!("attributes" in node)) return;
  for (const attribute of node.attributes as Array<Directive>) {
    if (attribute.type === "OnDirective")
      reject(
        attribute.start,
        `on:${attribute.name}`,
        `Write on${attribute.name}=${handlerPlaceholder} on an element or <svelte:window>, and pass a callback prop such as on${attribute.name} to a component instead of dispatching a component event.`,
      );
    else if (attribute.type === "LetDirective")
      reject(
        attribute.start,
        `let:${attribute.name}`,
        "Have the component pass the value as a snippet parameter, which you receive with {#snippet children(value)}...{/snippet}.",
      );
    else if (
      attribute.type === "Attribute" &&
      attribute.name === "slot" &&
      componentTypes.has(parent?.type ?? "")
    )
      reject(
        attribute.start,
        content.slice(attribute.start, attribute.end),
        "Pass the content as a snippet inside the component: {#snippet name()}...{/snippet}.",
      );
  }
}

function rejectLegacy(
  content: string,
  filename: string | undefined,
  root: AST.Root,
): void {
  const reject: Reject = (offset, construct, fix) =>
    fail(
      content,
      filename,
      offset,
      `${construct} is Svelte 4 syntax, and Svelte Native supports only Svelte 5 runes mode. ${fix}`,
    );
  if (root.options?.runes === false)
    fail(
      content,
      filename,
      root.options.start,
      "<svelte:options runes={false} /> turns off runes mode, which Svelte Native requires. Remove it and write the component with runes.",
    );
  rejectLegacyScript(root, reject);
  rejectLegacyImports(root, reject);
  visit([root.instance, root.module, root.fragment], [], (node, ancestors) => {
    const tag = legacyTags[node.type];
    if (tag != null) reject(node.start, ...tag);
    if (node.type === "Identifier" && "name" in node) {
      const name = String(node.name);
      const fix = legacyIdentifiers[name];
      if (fix != null) reject(node.start, name, fix);
    }
    rejectLegacyAttributes(content, node, ancestors.at(-1), reject);
  });
}

const helperExports: ReadonlyArray<
  [helper: string, name: string, module: string]
> = [
  [bindHelper, "bind", "renderer"],
  [groupHelper, "group", "renderer"],
  [groupCheckedHelper, "isCheckedIn", "renderer"],
  [motionHelper, "motion", "motion"],
  [transitionHelper, "transition", "transition"],
  [windowHelper, "Window", "window"],
  [htmlHelper, "Html", "html"],
];

function helperImports(helpers: Set<string>): string {
  const modules = new Map<string, Array<string>>();
  for (const [helper, name, module] of helperExports)
    if (helpers.has(helper))
      modules.set(module, [
        ...(modules.get(module) ?? []),
        `${name} as ${helper}`,
      ]);
  return [...modules]
    .map(
      ([module, names]) =>
        `import { ${names.join(", ")} } from "@sveltenative/core/${module}";`,
    )
    .join("");
}

function addScripts(
  content: string,
  code: MagicString,
  root: AST.Root,
  helpers: Set<string>,
  declarations: Array<string>,
): void {
  const imports = helperImports(helpers);
  const forward = declarations.join("");
  const script = root.instance ?? root.module;
  if (script == null) {
    if (imports !== "" || forward !== "")
      code.prepend(`<script>${imports}${forward}</script>\n`);
    return;
  }
  code.appendLeft(content.indexOf(">", script.start) + 1, imports);
  if (forward === "") return;
  if (root.instance == null) code.prepend(`<script>${forward}</script>\n`);
  else code.appendLeft(content.indexOf(">", root.instance.start) + 1, forward);
}

export function rewriteMarkup(
  content: string,
  filename?: string,
  { htmlSchemes = [] }: { htmlSchemes?: ReadonlyArray<string> } = {},
): { code: string; map: ReturnType<MagicString["generateMap"]> } | null {
  const isLegacy = legacyPattern.test(content);
  if (
    !isLegacy &&
    triggers.every((trigger) => !content.includes(trigger)) &&
    !/\s(?:ios|android):[a-z]/.test(content)
  )
    return null;
  const root = parse(content, { modern: true, filename });
  if (isLegacy) rejectLegacy(content, filename, root);
  const code = new MagicString(content);
  const helpers = new Set<string>();
  const rewrite: Rewrite = {
    content,
    filename,
    code,
    imported: imports(root),
    animated: new Set(),
    helpers,
  };
  const groups: Groups = {
    names: new Map(),
    indexes: new Map(),
    declarations: [],
  };
  for (const warning of placeExecution(content, root, code))
    warnOnce(
      `${filename ?? ""}:${warning.message}`,
      `${filename ?? "<unknown>"}:${warning.message}`,
    );
  const isSvgRoot = root.options?.namespace === "svg";
  visit(root.fragment, [], (node, ancestors) => {
    if (ancestors.some((ancestor) => ancestor.type === "SvelteHead")) return;
    if (node.type === "SvelteHead") {
      removeHead(content, filename, code, node);
      return;
    }
    if (node.type === "SvelteWindow" && "attributes" in node) {
      helpers.add(windowHelper);
      rewriteWindow(content, filename, code, node as Element);
      return;
    }
    if (node.type === "HtmlTag" && "expression" in node) {
      const expression = node.expression as Span;
      helpers.add(htmlHelper);
      code.overwrite(
        node.start,
        node.end,
        htmlTag(content.slice(expression.start, expression.end), htmlSchemes),
      );
      return;
    }
    const message = unsupported[node.type];
    if (message != null) fail(content, filename, node.start, message);
    fixSvgCasing(code, node, ancestors, isSvgRoot);
    keepNamespaced(code, node);
    if (isBindable(node)) rewriteDirectives(rewrite, node, ancestors, groups);
  });
  for (const offset of lazyScrollers(root)) code.appendLeft(offset, " lazy");
  if (!code.hasChanged()) return null;
  addScripts(content, code, root, helpers, groups.declarations);
  return {
    code: code.toString(),
    map: code.generateMap({ hires: true, source: filename }),
  };
}

const webFolder = `${import.meta.dirname.replaceAll("\\", "/")}/dom/`;

export function svelteNativePreprocess({
  platform,
  ...options
}: {
  htmlSchemes?: ReadonlyArray<string>;
  platform?: Platform;
} = {}): PreprocessorGroup {
  return {
    name: "sveltenative",
    markup: ({ content, filename }) => {
      if (filename?.replaceAll("\\", "/").startsWith(webFolder) === true)
        return;
      if (platform != null) checkPlatformElements(content, filename, platform);
      return (
        rewriteMarkup(content, filename, options) ?? {
          code: content,
          map: new MagicString(content).generateMap({
            hires: "boundary",
            source: filename,
          }),
        }
      );
    },
  };
}
