import type { SourceMap } from "magic-string";
import type { AST } from "svelte/compiler";
import MagicString from "magic-string";
import { parse } from "svelte/compiler";
import type { Attributes, ClassTable, State } from "./runtime.ts";
import { TAG_OF } from "./layout-encoding.ts";
import { COLUMN, ROW, SHAPE, SOURCE } from "./lowered.ts";
import { resolveClasses } from "./runtime.ts";
import { BOXES } from "./utilities.ts";

export const LOWERING_STATE: State = {
  dark: false,
  width: 390,
  height: 844,
  reduceMotion: false,
  rtl: false,
  disabled: false,
  platform: "ios",
  idiom: "phone",
  increaseContrast: false,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  pixelRatio: 3,
  fontScale: 1,
  containers: {},
};

export type LoweredMarkup = { code: string; map: SourceMap };

export type LoweringVerdict = {
  start: number;
  name: string;
  classes: string | null;
  reason: string | null;
};

type Layout = Map<number, Array<number>>;
type Resolved = { attrs: Attributes; layout: Layout };
type Items = "stretch" | "fit" | "native";
type Stack = {
  tag: typeof COLUMN | typeof ROW;
  spacing: number;
  alignment: string;
  justify: string | null;
  items: Items;
};

const DISPLAY = 1;
const POSITION = 2;
const BOX_SIZING = 3;
const DIRECTION = 6;
const WRAP = 7;
const JUSTIFY = 8;
const ITEMS = 10;
const GROW = 14;
const SHRINK = 15;
const BASIS = 16;
const ASPECT = 18;
const WIDTH = 19;
const HEIGHT = 20;
const ROW_GAP = 41;
const COLUMN_GAP = 42;
const LENGTH = 1;
const PERCENT = 2;
const FIT_CONTENT = 5;
const FLEX = 1;
const NONE = 3;
const RELATIVE = 1;
const ABSOLUTE = 2;
const BORDERS = new Set([33, 34, 35, 36]);
const EDGES = new Set([29, 30, 31, 32, ...BORDERS]);
const INSETS = { vertical: [37, 39], horizontal: [38, 40] };
const CONTAINER_TAGS: ReadonlySet<number> = new Set([
  DISPLAY,
  DIRECTION,
  WRAP,
  JUSTIFY,
  ITEMS,
  ROW_GAP,
  COLUMN_GAP,
]);
const INNER_TAGS: ReadonlySet<number> = new Set([
  ...CONTAINER_TAGS,
  BOX_SIZING,
  9,
  12,
  43,
  44,
  45,
  46,
  47,
  48,
  49,
  50,
  51,
]);
const SPACER_TAGS: ReadonlySet<number> = new Set([GROW, SHRINK, BASIS]);
const SHAPE_TAGS: ReadonlySet<number> = new Set([
  BOX_SIZING,
  ASPECT,
  WIDTH,
  HEIGHT,
  ...BORDERS,
]);
const EMITTED: ReadonlySet<string> = new Set([
  "spacing",
  "alignment",
  "boxitems",
  "boxjustify",
  SOURCE,
  "boxstyle",
]);
const LITERAL_SIZES: ReadonlySet<string> = new Set(["width", "height"]);
const JUSTIFY_NAMES: ReadonlyMap<number, string | null> = new Map([
  [0, null],
  [1, null],
  [3, null],
  [6, null],
  [2, "end"],
  [4, "end"],
  [5, "center"],
  [7, "between"],
  [8, "evenly"],
  [9, "around"],
]);
const CHILD_WIDTHS: ReadonlySet<number> = new Set([0, LENGTH, FIT_CONTENT]);
const CHILD_HEIGHTS: ReadonlySet<number> = new Set([0, LENGTH]);
const COLUMN_CHILDREN: ReadonlyMap<number, (unit: number) => boolean> = new Map(
  [
    [WIDTH, (unit: number) => CHILD_WIDTHS.has(unit) || unit === PERCENT],
    [HEIGHT, (unit: number) => CHILD_HEIGHTS.has(unit)],
    [SHRINK, () => true],
  ],
);
const ROW_CHILDREN: ReadonlyMap<number, (unit: number) => boolean> = new Map([
  [WIDTH, (unit: number) => CHILD_WIDTHS.has(unit)],
  [HEIGHT, (unit: number) => CHILD_HEIGHTS.has(unit)],
  [SHRINK, () => true],
  [GROW, () => true],
  [BASIS, (unit: number) => unit <= PERCENT],
]);
const COLUMN_JUSTIFY: ReadonlySet<string | null> = new Set([
  null,
  "end",
  "center",
]);
const SIZING_ATTRIBUTES: ReadonlySet<string> = new Set([
  "width",
  "height",
  "minwidth",
  "minheight",
  "maxwidth",
  "maxheight",
  "margin",
  "boxsizing",
  "layoutpriority",
]);
const CONTAINER_FRAME = "containerrelativeframe";
const FRAMING_ATTRIBUTES: ReadonlySet<string> = new Set([
  ...SIZING_ATTRIBUTES,
  "padding",
  "idealwidth",
  "idealheight",
  "framealignment",
  "aspectratio",
  "linebox",
  CONTAINER_FRAME,
  "grow",
  "shrink",
  "fixedsize",
]);
const TEXTS: ReadonlySet<string> = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);
const GROUPED: ReadonlySet<string> = new Set([
  "dialog",
  "sn-inspector",
  "sn-swipe-actions",
  "sn-tab",
  "sn-toolbar",
  "sn-section",
]);
const START = new Set([1, 3]);
const STRETCH = new Set([0, 7]);
const CENTER = 5;
const END = new Set([2, 4]);
const PROPERTIES = new Map(
  [...TAG_OF].map(([property, { tag }]) => [tag, property]),
);
const ARITY = new Map(
  Array.from(TAG_OF.values(), ({ tag, kind }) => [
    tag,
    kind === "length" || kind === "placement"
      ? 2
      : kind === "template" || kind === "tracks"
        ? 0
        : 1,
  ]),
);

function decode(layout: unknown): Layout | null {
  if (layout == null) return new Map();
  if (!Array.isArray(layout)) return null;
  const values: Array<number> = [];
  for (const value of layout) {
    if (typeof value !== "number") return null;
    values.push(value);
  }
  const entries: Layout = new Map();
  let index = 0;
  while (index < values.length) {
    const tag = values[index] ?? 0;
    const arity = ARITY.get(tag) ?? 0;
    if (arity === 0 || index + arity >= values.length) return null;
    entries.set(tag, values.slice(index + 1, index + 1 + arity));
    index += 1 + arity;
  }
  return entries;
}

export type Subjects = Array<ReadonlyArray<string>>;

type Found = { scoped: Subjects; global: Subjects };

function parseMarkup(source: string, filename?: string): AST.Root | null {
  try {
    return parse(source, { modern: true, filename });
  } catch {
    return null;
  }
}

function isGlobalPseudo(
  selector: AST.CSS.SimpleSelector,
): selector is AST.CSS.PseudoClassSelector {
  return selector.type === "PseudoClassSelector" && selector.name === "global";
}

function hasBareGlobal(
  complexes: ReadonlyArray<AST.CSS.ComplexSelector>,
): boolean {
  return complexes.some((complex) =>
    complex.children.some((relative) =>
      relative.selectors.some(
        (selector) => isGlobalPseudo(selector) && selector.args == null,
      ),
    ),
  );
}

function collectRelative(
  relative: AST.CSS.RelativeSelector,
  isGlobal: boolean,
  found: Found,
): void {
  const classes: Array<string> = [];
  let type: string | null = null;
  for (const selector of relative.selectors) {
    if (selector.type === "TypeSelector") type = selector.name;
    else if (selector.type === "ClassSelector") classes.push(selector.name);
    else if (selector.type === "PseudoClassSelector" && selector.args != null)
      collectSubjects(
        selector.args,
        isGlobal || selector.name === "global",
        found,
      );
  }
  if (relative.selectors.some((selector) => isGlobalPseudo(selector))) return;
  if (type != null && type !== "div" && type !== "*") return;
  if (isGlobal) found.global.push(classes);
  else if (type === "div") found.scoped.push(classes);
}

function collectSubjects(
  list: AST.CSS.SelectorList,
  isGlobal: boolean,
  found: Found,
): void {
  for (const complex of list.children) {
    const isGlobalComplex = isGlobal || hasBareGlobal([complex]);
    for (const relative of complex.children)
      collectRelative(relative, isGlobalComplex, found);
  }
}

function collectRules(
  children: Array<AST.CSS.Declaration | AST.CSS.Rule | AST.CSS.Atrule>,
  isGlobal: boolean,
  found: Found,
): void {
  for (const node of children) {
    if (node.type === "Rule") {
      collectSubjects(node.prelude, isGlobal, found);
      collectRules(
        node.block.children,
        isGlobal || hasBareGlobal(node.prelude.children),
        found,
      );
    } else if (node.type === "Atrule" && node.block != null)
      collectRules(node.block.children, isGlobal, found);
  }
}

function subjectsOf({ css }: AST.Root): Found {
  const found: Found = { scoped: [], global: [] };
  if (css != null) collectRules(css.children, false, found);
  return found;
}

export function globalSubjects(source: string): Subjects {
  const root = parseMarkup(source);
  return root == null ? [] : subjectsOf(root).global;
}

type TemplateNode = AST.Fragment["nodes"][number];

const boxes = new Set(BOXES);
const sectionSlots = new Set(["header", "footer"]);
const LIST_HOSTS: ReadonlySet<string> = new Set(["sn-list", "sn-section"]);
const FLOW_BLOCKS: ReadonlySet<string> = new Set([
  "IfBlock",
  "EachBlock",
  "KeyBlock",
]);
const FULL_WIDTH_ATTRIBUTES: ReadonlySet<string> = new Set([
  "boxstyle",
  "width",
  "boxsizing",
]);

function resolved(
  table: ClassTable,
  tag: string,
  classes: string,
): Resolved | null {
  const resolution = resolveClasses(table, tag, classes, LOWERING_STATE);
  if (
    resolution.reactive ||
    resolution.contextual ||
    resolution.attrs.container !== undefined ||
    resolution.unmatched.length > 0 ||
    resolution.misplaced.length > 0
  )
    return null;
  const layout = decode(resolution.attrs.boxstyle);
  return layout == null ? null : { attrs: resolution.attrs, layout };
}

function textOf(value: AST.Attribute["value"]): string | undefined {
  if (!Array.isArray(value)) return undefined;
  let text = "";
  for (const part of value) {
    if (part.type !== "Text") return undefined;
    text += part.data;
  }
  return text;
}

function staticClass(element: AST.RegularElement): string | null | undefined {
  let classes: string | null = null;
  for (const attribute of element.attributes) {
    if (
      attribute.type !== "Attribute" ||
      attribute.name === "style" ||
      EMITTED.has(attribute.name)
    )
      return undefined;
    if (attribute.name !== "class") continue;
    const text = textOf(attribute.value);
    if (text == null) return undefined;
    classes = text;
  }
  return classes;
}

function childClass(element: AST.RegularElement): string | null | undefined {
  let classes: string | null = null;
  for (const attribute of element.attributes) {
    if (
      attribute.type === "SpreadAttribute" ||
      attribute.type === "ClassDirective" ||
      attribute.type === "StyleDirective" ||
      (attribute.type === "Attribute" && attribute.name === "style")
    )
      return undefined;
    if (attribute.type !== "Attribute" || attribute.name !== "class") continue;
    const text = textOf(attribute.value);
    if (text == null) return undefined;
    classes = text;
  }
  return classes;
}

function attributeNames(element: AST.RegularElement): Array<string> {
  const names: Array<string> = [];
  for (const attribute of element.attributes)
    if (attribute.type === "Attribute")
      names.push(
        attribute.name.startsWith("ios:")
          ? attribute.name.slice(4).replaceAll("-", "")
          : attribute.name,
      );
  return names;
}

function isLiteralSize(attribute: AST.Attribute): boolean {
  const { value } = attribute;
  if (
    value === true ||
    Array.isArray(value) ||
    !LITERAL_SIZES.has(attribute.name)
  )
    return false;
  const { expression } = value;
  return expression.type === "Literal" && typeof expression.value === "number";
}

function sizingAttribute(element: AST.RegularElement): string | undefined {
  for (const attribute of element.attributes)
    if (
      attribute.type === "Attribute" &&
      SIZING_ATTRIBUTES.has(attribute.name) &&
      !isLiteralSize(attribute)
    )
      return attribute.name;
  return undefined;
}

function length(layout: Layout, tag: number): number | null {
  const value = layout.get(tag);
  if (value == null) return 0;
  return value[0] === LENGTH ? (value[1] ?? 0) : null;
}

function hasAnyTag(layout: Layout, tags: ReadonlySet<number>): boolean {
  for (const tag of layout.keys()) if (tags.has(tag)) return true;
  return false;
}

function hasOnlyTags(layout: Layout, tags: ReadonlySet<number>): boolean {
  for (const tag of layout.keys()) if (!tags.has(tag)) return false;
  return true;
}

function unitOf(layout: Layout, tag: number): number | undefined {
  return layout.get(tag)?.[0];
}

function named(tag: number): string {
  return PROPERTIES.get(tag) ?? `tag ${String(tag)}`;
}

function present(
  fragments: Array<AST.Fragment | null | undefined>,
): Array<AST.Fragment> {
  const found: Array<AST.Fragment> = [];
  for (const fragment of fragments) if (fragment != null) found.push(fragment);
  return found;
}

function nestedFragments(node: TemplateNode): Array<AST.Fragment> {
  switch (node.type) {
    case "IfBlock": {
      return present([node.consequent, node.alternate]);
    }
    case "EachBlock": {
      return present([node.body, node.fallback]);
    }
    case "AwaitBlock": {
      return present([node.pending, node.then, node.catch]);
    }
    case "SnippetBlock": {
      return [node.body];
    }
    default: {
      return "fragment" in node ? [node.fragment] : [];
    }
  }
}

const CONTENT_REASONS: Partial<Record<TemplateNode["type"], string>> = {
  Component: "a component among the children",
  SvelteComponent: "a component among the children",
  SvelteElement: "a dynamic element among the children",
  RenderTag: "a snippet among the children",
  HtmlTag: "raw HTML among the children",
  ExpressionTag: "text among the children",
  AwaitBlock: "an await block among the children",
  SnippetBlock: "a snippet among the children",
  SlotElement: "a slot among the children",
};

function listElements(
  fragment: AST.Fragment,
  elements: Array<AST.RegularElement>,
): string | null {
  for (const node of fragment.nodes) {
    switch (node.type) {
      case "Comment":
      case "ConstTag": {
        break;
      }
      case "Text": {
        if (node.data.trim() !== "") return "text among the children";
        break;
      }
      case "RegularElement": {
        elements.push(node);
        break;
      }
      case "IfBlock":
      case "EachBlock":
      case "KeyBlock": {
        for (const inner of nestedFragments(node)) {
          const reason = listElements(inner, elements);
          if (reason != null) return reason;
        }
        break;
      }
      default: {
        return (
          CONTENT_REASONS[node.type] ?? `a ${node.type} among the children`
        );
      }
    }
  }
  return null;
}

function layoutOf(
  table: ClassTable,
  element: AST.RegularElement,
): Layout | null {
  const classes = staticClass(element);
  if (classes == null) return null;
  return resolved(table, element.name, classes)?.layout ?? null;
}

function isPositioned(table: ClassTable, element: AST.RegularElement): boolean {
  const layout = layoutOf(table, element);
  return layout != null && unitOf(layout, POSITION) === ABSOLUTE;
}

function isLayer(table: ClassTable, element: AST.RegularElement): boolean {
  if (!boxes.has(element.name)) return false;
  const layout = layoutOf(table, element);
  if (layout == null || unitOf(layout, DISPLAY) === NONE) return false;
  const isSet = (tag: number): boolean => {
    const unit = unitOf(layout, tag);
    return unit === LENGTH || unit === PERCENT;
  };
  return (
    INSETS.vertical.some((tag) => isSet(tag)) &&
    INSETS.horizontal.some((tag) => isSet(tag))
  );
}

function isEmpty(element: AST.RegularElement): boolean {
  return element.fragment.nodes.length === 0;
}

function isSpacer(element: AST.RegularElement, layout: Layout): boolean {
  return (
    element.name === "div" &&
    isEmpty(element) &&
    attributeNames(element).every((name) => name === "class") &&
    hasOnlyTags(layout, SPACER_TAGS) &&
    (layout.get(GROW)?.[0] ?? 0) > 0
  );
}

function childLayout(
  table: ClassTable,
  element: AST.RegularElement,
): Layout | string {
  const { name } = element;
  if (GROUPED.has(name)) return `a ${name} child`;
  const classes = childClass(element);
  if (classes === undefined) return "a child with a dynamic class or style";
  const child = resolved(table, name, classes ?? "");
  if (child == null) return "a child whose classes don't resolve statically";
  const sizing = sizingAttribute(element);
  return sizing == null ? child.layout : `a ${sizing} attribute on a child`;
}

function childTagReason(
  tag: number,
  unit: number,
  isColumn: boolean,
): string | null {
  if (INNER_TAGS.has(tag))
    return tag === DISPLAY && unit === NONE ? "a hidden child" : null;
  if (EDGES.has(tag))
    return unit === LENGTH ? null : `a child with a percentage ${named(tag)}`;
  if ((isColumn ? COLUMN_CHILDREN : ROW_CHILDREN).get(tag)?.(unit) === true)
    return null;
  if (tag === WIDTH || tag === HEIGHT) return `a child with this ${named(tag)}`;
  return `a child with ${named(tag)}${isColumn ? " in a column" : ""}`;
}

function childOf(
  table: ClassTable,
  element: AST.RegularElement,
  isColumn: boolean,
): string | null {
  const layout = childLayout(table, element);
  if (typeof layout === "string") return layout;
  if (isColumn && isSpacer(element, layout))
    return "a flex-1 spacer in a column";
  for (const [tag, [unit = 0]] of layout) {
    const reason = childTagReason(tag, unit, isColumn);
    if (reason != null) return reason;
  }
  return null;
}

function alignmentOf(
  items: number,
  [start, center, end]: [string, string, string],
): string | null {
  if (items === CENTER) return center;
  if (END.has(items)) return end;
  return START.has(items) || STRETCH.has(items) ? start : null;
}

function isContainerTag(
  layout: Layout,
  tag: number,
  [unit = 0, value = 0]: Array<number>,
): boolean {
  if (CONTAINER_TAGS.has(tag)) return true;
  if (tag === POSITION) return unit === RELATIVE;
  if (EDGES.has(tag)) return unit === LENGTH;
  if (tag === WIDTH)
    return unit === FIT_CONTENT || (unit === PERCENT && value === 1);
  return tag === BOX_SIZING && !layout.has(WIDTH);
}

function containerReason(
  layout: Layout,
  isLayered: boolean,
  attributes: Array<string>,
): string | null {
  if (unitOf(layout, DISPLAY) !== FLEX) return "not a flex container";
  if (isLayered && unitOf(layout, POSITION) !== RELATIVE)
    return "absolute children without a relative container";
  if ((unitOf(layout, DIRECTION) ?? 0) > 1) return "a reversed direction";
  if ((unitOf(layout, WRAP) ?? 0) !== 0) return "a wrapping row";
  for (const [tag, values] of layout)
    if (!isContainerTag(layout, tag, values))
      return `a container with ${named(tag)}`;
  const hasBorder = [...BORDERS].some((tag) => (layout.get(tag)?.[1] ?? 0) > 0);
  if (isLayered && hasBorder) return "a border around absolute children";
  const framing = attributes.find((name) => FRAMING_ATTRIBUTES.has(name));
  return framing == null ? null : `a ${framing} attribute on the container`;
}

function axisOf(layout: Layout): Stack | string {
  const isColumn = unitOf(layout, DIRECTION) === 1;
  const align = unitOf(layout, ITEMS) ?? 0;
  if (!isColumn && STRETCH.has(align)) return "a row that stretches children";
  const spacing = length(layout, isColumn ? ROW_GAP : COLUMN_GAP);
  if (spacing == null) return "a gap that isn't a fixed length";
  const alignment = alignmentOf(
    align,
    isColumn ? ["leading", "center", "trailing"] : ["top", "center", "bottom"],
  );
  if (alignment == null) return "baseline alignment";
  const justify = JUSTIFY_NAMES.get(unitOf(layout, JUSTIFY) ?? 0);
  if (justify === undefined) return "this justify-content";
  if (isColumn && !COLUMN_JUSTIFY.has(justify))
    return `justify-content ${justify} in a column`;
  return {
    tag: isColumn ? COLUMN : ROW,
    spacing,
    alignment,
    justify,
    items: STRETCH.has(align) ? "stretch" : "fit",
  };
}

type NativeChild = (element: AST.RegularElement) => boolean;

function leafKind(
  table: ClassTable,
  element: AST.RegularElement,
): "text" | "icon" | null {
  const isText = TEXTS.has(element.name);
  if (!isText && element.name !== "sn-icon") return null;
  const layout = childLayout(table, element);
  if (typeof layout === "string" || layout.size > 0) return null;
  const names = attributeNames(element);
  if (
    names.some((name) => FRAMING_ATTRIBUTES.has(name) || name === "alignment")
  )
    return null;
  return isText ? "text" : "icon";
}

function isFull(layout: Layout): boolean {
  const [unit, value] = layout.get(WIDTH) ?? [];
  return unit === PERCENT && value === 1;
}

function onlyElement(element: AST.RegularElement): TemplateNode | undefined {
  const [only, ...rest] = element.fragment.nodes.filter(
    (node) =>
      node.type !== "Comment" &&
      !(node.type === "Text" && node.data.trim() === ""),
  );
  return rest.length > 0 ? undefined : only;
}

function isCheckboxLabel(element: AST.RegularElement): boolean {
  if (element.name !== "label" || element.attributes.length > 0) return false;
  const input = onlyElement(element);
  if (
    input?.type !== "RegularElement" ||
    input.name !== "input" ||
    input.fragment.nodes.length > 0
  )
    return false;
  let isCheckbox = false;
  for (const attribute of input.attributes) {
    if (attribute.type === "BindDirective") continue;
    if (attribute.type !== "Attribute") return false;
    const { name } = attribute;
    if (name === "type") isCheckbox = textOf(attribute.value) === "checkbox";
    else if (name === "class" || FRAMING_ATTRIBUTES.has(name)) return false;
  }
  return isCheckbox;
}

function isIconButton(table: ClassTable, element: AST.RegularElement): boolean {
  if (element.name !== "button") return false;
  for (const attribute of element.attributes)
    if (
      attribute.type === "SpreadAttribute" ||
      attribute.type === "ClassDirective" ||
      attribute.type === "StyleDirective" ||
      (attribute.type === "Attribute" &&
        (attribute.name === "class" ||
          attribute.name === "style" ||
          FRAMING_ATTRIBUTES.has(attribute.name)))
    )
      return false;
  const icon = onlyElement(element);
  return (
    icon?.type === "RegularElement" &&
    icon.fragment.nodes.length === 0 &&
    leafKind(table, icon) === "icon"
  );
}

function spacerGrowth(layout: Layout): number {
  return (layout.get(BASIS)?.[1] ?? 0) === 0 ? (layout.get(GROW)?.[0] ?? 0) : 0;
}

function isNativeStack(
  table: ClassTable,
  layout: Layout,
  stack: Stack,
  flow: Array<AST.RegularElement>,
  isNativeChild: NativeChild,
): boolean {
  const isRow = stack.tag === ROW;
  const isFilling = isRow && isFull(layout);
  if (
    stack.items !== "fit" ||
    stack.justify != null ||
    (!isFilling && unitOf(layout, WIDTH) !== FIT_CONTENT)
  )
    return false;
  const growths = new Set<number>();
  for (const child of flow) {
    const role = nativeRole(table, child, isRow, isNativeChild);
    if (role == null || (typeof role === "number" && !isFilling)) return false;
    if (typeof role === "number") growths.add(role);
  }
  return growths.size <= 1;
}

function nativeRole(
  table: ClassTable,
  child: AST.RegularElement,
  isRow: boolean,
  isNativeChild: NativeChild,
): number | "fixed" | "flexible" | null {
  const layout = childLayout(table, child);
  if (isRow && typeof layout !== "string" && isSpacer(child, layout)) {
    const growth = spacerGrowth(layout);
    return growth > 0 ? growth : null;
  }
  if (isRow && (isCheckboxLabel(child) || isIconButton(table, child)))
    return "fixed";
  const kind = leafKind(table, child);
  if (kind === "icon") return "fixed";
  if (kind === "text" || (boxes.has(child.name) && isNativeChild(child)))
    return "flexible";
  return null;
}

function canFillWithoutWidth(
  table: ClassTable,
  element: AST.RegularElement,
  stack: Stack,
): boolean {
  if (stack.items !== "native") return true;
  for (const node of element.fragment.nodes) {
    if (node.type !== "RegularElement") continue;
    const layout = childLayout(table, node);
    if (typeof layout !== "string" && isSpacer(node, layout)) return true;
  }
  return false;
}

function stackOf(
  table: ClassTable,
  element: AST.RegularElement,
  classes: string,
  isNativeChild: NativeChild,
): Stack | string {
  const flow: Array<AST.RegularElement> = [];
  const content = listElements(element.fragment, flow);
  if (content != null) return content;
  const container = resolved(table, element.name, classes);
  if (container == null) return "classes that don't resolve statically";
  const layers = flow.filter((child) => isPositioned(table, child));
  const reason = containerReason(
    container.layout,
    layers.length > 0,
    attributeNames(element),
  );
  if (reason != null) return reason;
  if (layers.some((layer) => !isLayer(table, layer)))
    return "an absolute child that doesn't cover the container";
  const stack = axisOf(container.layout);
  if (typeof stack === "string") return stack;
  for (const child of flow) {
    if (layers.includes(child)) continue;
    const refusal = childOf(table, child, stack.tag === COLUMN);
    if (refusal != null) return refusal;
  }
  return layers.length === 0 &&
    isNativeStack(table, container.layout, stack, flow, isNativeChild)
    ? { ...stack, items: "native" }
    : stack;
}

function isShape(
  table: ClassTable,
  element: AST.RegularElement,
  subjects: Subjects,
  classes: string | null | undefined,
): boolean {
  if (classes == null || element.name !== "div" || !isEmpty(element))
    return false;
  const names = attributeNames(element);
  const isRelative = names.includes(CONTAINER_FRAME);
  if (
    isSelected(subjects, classes) ||
    names.some(
      (name) =>
        (FRAMING_ATTRIBUTES.has(name) && name !== CONTAINER_FRAME) ||
        name.startsWith("on"),
    )
  )
    return false;
  const shape = resolved(table, element.name, classes);
  if (shape == null) return false;
  const { attrs, layout } = shape;
  for (const [tag, [unit = 0]] of layout) {
    if (tag === SHRINK && unit === 0) continue;
    if (
      !SHAPE_TAGS.has(tag) ||
      (tag !== ASPECT && tag !== BOX_SIZING && unit !== LENGTH)
    )
      return false;
  }
  return (
    (layout.has(WIDTH) || isRelative) &&
    (layout.has(HEIGHT) || layout.has(ASPECT)) &&
    (attrs.background !== undefined ||
      attrs.border !== undefined ||
      names.includes("background"))
  );
}

function keptClasses(
  table: ClassTable,
  classes: string,
  isNative: boolean,
  canDropFullWidth: boolean,
): string | null {
  const kept: Array<string> = [];
  for (const token of classes.split(/\s+/)) {
    if (token === "") continue;
    const single = resolved(table, "div", token);
    if (single == null) return null;
    const isOnly = (tag: number, unit: number): boolean =>
      single.layout.size === 1 && unitOf(single.layout, tag) === unit;
    const keys = Object.keys(single.attrs);
    const isContainerOnly =
      keys.every((key) => key === "boxstyle") &&
      (hasOnlyTags(single.layout, CONTAINER_TAGS) ||
        isOnly(POSITION, RELATIVE) ||
        (isNative && isOnly(WIDTH, FIT_CONTENT)));
    const isFilling =
      canDropFullWidth &&
      single.layout.size === 1 &&
      isFull(single.layout) &&
      keys.every((key) => FULL_WIDTH_ATTRIBUTES.has(key));
    if (isContainerOnly || isFilling) continue;
    if (hasAnyTag(single.layout, CONTAINER_TAGS)) return null;
    kept.push(token);
  }
  return kept.join(" ");
}

function isSelected(subjects: Subjects, classes: string): boolean {
  const tokens = new Set(classes.split(/\s+/));
  return subjects.some((subject) => subject.every((name) => tokens.has(name)));
}

type Visit = {
  source: string;
  isProduction: boolean;
  subjects: Subjects;
  output: MagicString;
  verdicts: Array<LoweringVerdict>;
  nested: Set<AST.RegularElement>;
  listed: Set<AST.RegularElement>;
};

function renamed(
  {
    source,
    output,
    isProduction,
  }: Pick<Visit, "source" | "output" | "isProduction">,
  element: AST.RegularElement,
  tag: string,
): void {
  const nameStart = element.start + 1;
  output.overwrite(nameStart, nameStart + element.name.length, tag);
  if (!isProduction)
    output.appendLeft(
      nameStart + element.name.length,
      ` ${SOURCE}="${element.name}"`,
    );
  const closing = `</${element.name}>`;
  if (source.slice(element.end - closing.length, element.end) === closing)
    output.overwrite(element.end - closing.length + 2, element.end - 1, tag);
}

function rewrite(
  { source, output, isProduction }: Visit,
  element: AST.RegularElement,
  stack: Stack,
  kept: string,
): void {
  const nameStart = element.start + 1;
  renamed({ source, output, isProduction }, element, stack.tag);
  for (const attribute of element.attributes) {
    if (attribute.type !== "Attribute" || attribute.name !== "class") continue;
    if (kept === "")
      output.remove(
        attribute.start - (source[attribute.start - 1] === " " ? 1 : 0),
        attribute.end,
      );
    else output.overwrite(attribute.start, attribute.end, `class="${kept}"`);
  }
  const justify = stack.justify == null ? "" : ` boxjustify="${stack.justify}"`;
  output.appendLeft(
    nameStart + element.name.length,
    ` spacing={${String(stack.spacing)}} alignment="${stack.alignment}" boxitems="${stack.items}"${justify}`,
  );
}

function loweringOf(
  table: ClassTable,
  element: AST.RegularElement,
  subjects: Subjects,
  classes: string | null | undefined,
  isNested = false,
  isListed = false,
): string | { stack: Stack; kept: string } {
  if (classes === undefined) return "a dynamic class, style, or directive";
  if (classes == null) return "no classes";
  if (isSelected(subjects, classes)) return "a stylesheet rule selects it";
  const stack = stackOf(table, element, classes, (child) => {
    const lowering = loweringOf(table, child, subjects, staticClass(child));
    const layout = layoutOf(table, child);
    return (
      typeof lowering !== "string" &&
      lowering.stack.items === "native" &&
      layout != null &&
      unitOf(layout, WIDTH) === FIT_CONTENT
    );
  });
  if (typeof stack === "string") return stack;
  const kept = keptClasses(
    table,
    classes,
    isNested && stack.items === "native",
    isListed && canFillWithoutWidth(table, element, stack),
  );
  return kept == null
    ? "classes that mix container and box styles"
    : { stack, kept };
}

function lowerElement(
  table: ClassTable,
  element: AST.RegularElement,
  context: Visit,
): void {
  const classes = staticClass(element);
  const lowering = loweringOf(
    table,
    element,
    context.subjects,
    classes,
    context.nested.has(element),
    context.listed.has(element),
  );
  const isLowered = typeof lowering !== "string";
  const isShaped =
    !isLowered && isShape(table, element, context.subjects, classes);
  context.verdicts.push({
    start: element.start,
    name: element.name,
    classes: classes ?? null,
    reason: isLowered || isShaped ? null : lowering,
  });
  if (isShaped) renamed(context, element, SHAPE);
  if (!isLowered) return;
  rewrite(context, element, lowering.stack, lowering.kept);
  if (lowering.stack.items !== "native") return;
  const flow: Array<AST.RegularElement> = [];
  listElements(element.fragment, flow);
  for (const child of flow) context.nested.add(child);
}

function hostOf(node: TemplateNode, host?: string): string | undefined {
  if (node.type === "RegularElement") return node.name;
  return FLOW_BLOCKS.has(node.type) ? host : undefined;
}

function visit(
  table: ClassTable,
  fragment: AST.Fragment,
  context: Visit,
  parent?: string,
  host?: string,
): void {
  for (const node of fragment.nodes) {
    const isElement = node.type === "RegularElement";
    if (isElement && host != null && LIST_HOSTS.has(host))
      context.listed.add(node);
    if (
      isElement &&
      boxes.has(node.name) &&
      !(parent === "sn-section" && sectionSlots.has(node.name))
    )
      lowerElement(table, node, context);
    for (const nested of nestedFragments(node))
      visit(
        table,
        nested,
        context,
        isElement ? node.name : parent,
        hostOf(node, host),
      );
  }
}

function lowered(
  source: string,
  table: ClassTable,
  filename: string | undefined,
  globals: Subjects,
  isProduction: boolean,
): { output: MagicString; verdicts: Array<LoweringVerdict> } {
  const root = parseMarkup(source, filename);
  const context: Visit = {
    source,
    isProduction,
    subjects: [...globals],
    output: new MagicString(source),
    verdicts: [],
    nested: new Set(),
    listed: new Set(),
  };
  if (root != null) {
    const own = subjectsOf(root);
    context.subjects.push(...own.global, ...own.scoped);
    visit(table, root.fragment, context);
  }
  return context;
}

export function explainMarkup(
  source: string,
  table: ClassTable,
  filename?: string,
  globals: Subjects = [],
): Array<LoweringVerdict> {
  return lowered(source, table, filename, globals, false).verdicts;
}

export function lowerMarkup(
  source: string,
  table: ClassTable,
  filename?: string,
  globals: Subjects = [],
  isProduction = false,
): LoweredMarkup | null {
  const { output } = lowered(source, table, filename, globals, isProduction);
  if (!output.hasChanged()) return null;
  return {
    code: output.toString(),
    map: output.generateMap({
      hires: "boundary",
      source: filename,
      includeContent: true,
    }),
  };
}
