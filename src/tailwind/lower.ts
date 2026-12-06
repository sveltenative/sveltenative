import type { SourceMap } from "magic-string";
import type { AST } from "svelte/compiler";
import MagicString from "magic-string";
import { parse } from "svelte/compiler";
import type { Attributes, ClassTable, Rule, State } from "./runtime.ts";
import type { Declaration } from "./utilities.ts";
import { parseDeclarations, splitOutside } from "./css-declarations.ts";
import { styleRules } from "./css-rules.ts";
import { TAG_OF } from "./layout-encoding.ts";
import { COLUMN, ROW, SHAPE, SOURCE } from "./lowered.ts";
import {
  inlineOrdered,
  resolveClasses,
  styleKey,
  styleToken,
  withSheets,
} from "./runtime.ts";
import { fixedStyle } from "./styles.ts";
import { compileStylesheet } from "./stylesheet.ts";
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
  style: string | null;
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

type Subject = { tag: string | null; classes: ReadonlyArray<string> };

type SheetRule = {
  node: AST.CSS.Rule;
  selectors: Subjects;
  declarations: Array<AST.CSS.Declaration>;
};

type Sheet = {
  simple: Array<SheetRule>;
  complex: Array<Subject>;
  tagged: Array<Subject>;
  bare: Array<{ tag: string; declarations: Array<AST.CSS.Declaration> }>;
  names: Map<AST.CSS.Rule, Set<string>>;
};

type Found = { global: Subjects; sheet: Sheet };

type Scope = {
  table: ClassTable;
  base: ClassTable;
  sheet: Sheet;
  globals: Subjects;
  named: ReadonlySet<string>;
  refused: Set<AST.RegularElement>;
  declarations: Map<AST.CSS.Declaration, Resolved | null>;
  source: string;
  scoped: string;
};

type Kept = {
  classes: Array<string>;
  style: string | null;
  drops: Map<SheetRule, ReadonlySet<number>>;
};

type Lowering = { stack: Stack; kept: Kept };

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
}

function compoundOf(relative: AST.CSS.RelativeSelector): Subject | null {
  if (relative.selectors.some((selector) => isGlobalPseudo(selector)))
    return null;
  let tag: string | null = null;
  const classes: Array<string> = [];
  for (const selector of relative.selectors)
    if (selector.type === "TypeSelector" && selector.name !== "*")
      tag = selector.name;
    else if (selector.type === "ClassSelector") classes.push(selector.name);
  return { tag, classes };
}

function namesOf(list: AST.CSS.SelectorList, names: Set<string>): Set<string> {
  for (const complex of list.children)
    for (const relative of complex.children)
      for (const selector of relative.selectors)
        if (selector.type === "ClassSelector") names.add(selector.name);
        else if (
          selector.type === "PseudoClassSelector" &&
          selector.args != null
        )
          namesOf(selector.args, names);
  return names;
}

function isSimple(node: AST.CSS.Rule, isNested: boolean): boolean {
  return (
    !isNested &&
    node.block.children.every((child) => child.type === "Declaration") &&
    node.prelude.children.every(({ children }) => {
      const relative = children[0];
      return (
        children.length === 1 &&
        relative != null &&
        relative.selectors.length > 0 &&
        relative.selectors.every(
          (selector) => selector.type === "ClassSelector",
        )
      );
    })
  );
}

function collectScoped(
  node: AST.CSS.Rule,
  isNested: boolean,
  sheet: Sheet,
): void {
  sheet.names.set(node, namesOf(node.prelude, new Set()));
  const declarations = node.block.children.filter(
    (child): child is AST.CSS.Declaration => child.type === "Declaration",
  );
  if (isSimple(node, isNested)) {
    sheet.simple.push({
      node,
      selectors: node.prelude.children.map(({ children }) =>
        children.flatMap((relative) => compoundOf(relative)?.classes ?? []),
      ),
      declarations,
    });
    return;
  }
  for (const complex of node.prelude.children) {
    const compounds = complex.children.map((relative) => compoundOf(relative));
    for (const compound of compounds)
      if (compound?.tag != null) sheet.tagged.push(compound);
    const subject = compounds.at(-1);
    if (subject == null) continue;
    sheet.complex.push(subject);
    if (subject.tag != null && subject.classes.length === 0)
      sheet.bare.push({ tag: subject.tag, declarations });
  }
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
  isNested: boolean,
  found: Found,
): void {
  for (const node of children) {
    if (node.type === "Rule") {
      collectSubjects(node.prelude, isGlobal, found);
      const isRuleGlobal = isGlobal || hasBareGlobal(node.prelude.children);
      if (!isRuleGlobal) collectScoped(node, isNested, found.sheet);
      collectRules(node.block.children, isRuleGlobal, true, found);
    } else if (node.type === "Atrule" && node.block != null)
      collectRules(node.block.children, isGlobal, true, found);
  }
}

function subjectsOf({ css }: AST.Root): Found {
  const found: Found = {
    global: [],
    sheet: { simple: [], complex: [], tagged: [], bare: [], names: new Map() },
  };
  if (css != null) collectRules(css.children, false, false, found);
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

type Styling = { classes: string | null; style: string | null };

const STYLED: ReadonlySet<string> = new Set(["class", "style"]);
const DYNAMIC_CLASS = "a dynamic class, spread, or directive";
const SCOPE_CLASS = "svelte-lowering";
const SHEET_ORDER = 1e9;
const SHARED_RULE =
  "a stylesheet rule shared with an element that doesn't lower the same way";

function styled(styling: Styling, attribute: AST.Attribute): string | null {
  const text = textOf(attribute.value);
  if (text == null)
    return attribute.name === "style" ? "a dynamic style" : DYNAMIC_CLASS;
  if (attribute.name === "class") styling.classes = text;
  else styling.style = text;
  return null;
}

function stylingOf(element: AST.RegularElement): Styling | string {
  const styling: Styling = { classes: null, style: null };
  for (const attribute of element.attributes) {
    if (attribute.type === "StyleDirective") return "a style: directive";
    if (attribute.type !== "Attribute" || EMITTED.has(attribute.name))
      return DYNAMIC_CLASS;
    if (!STYLED.has(attribute.name)) continue;
    const reason = styled(styling, attribute);
    if (reason != null) return reason;
  }
  return styling;
}

const UNSTYLED_CHILD: ReadonlySet<string> = new Set([
  "SpreadAttribute",
  "ClassDirective",
  "StyleDirective",
]);

function childStyling(element: AST.RegularElement): Styling | undefined {
  const styling: Styling = { classes: null, style: null };
  for (const attribute of element.attributes) {
    if (UNSTYLED_CHILD.has(attribute.type)) return undefined;
    if (attribute.type !== "Attribute" || !STYLED.has(attribute.name)) continue;
    if (styled(styling, attribute) != null) return undefined;
  }
  return styling;
}

function classList(classes: string | null): Array<string> {
  return (classes ?? "").split(/\s+/).filter((token) => token !== "");
}

function tokensOf(scope: Scope, { classes, style }: Styling): string {
  const key = style == null ? "" : styleKey(style);
  return [classes ?? "", key === "" ? "" : styleToken(key), scope.scoped]
    .filter((part) => part !== "")
    .join(" ");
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

function layoutOf(scope: Scope, element: AST.RegularElement): Layout | null {
  const styling = stylingOf(element);
  if (typeof styling === "string") return null;
  return (
    resolved(scope.table, element.name, tokensOf(scope, styling))?.layout ??
    null
  );
}

function isPositioned(scope: Scope, element: AST.RegularElement): boolean {
  const layout = layoutOf(scope, element);
  return layout != null && unitOf(layout, POSITION) === ABSOLUTE;
}

function isLayer(scope: Scope, element: AST.RegularElement): boolean {
  if (!boxes.has(element.name)) return false;
  const layout = layoutOf(scope, element);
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
    attributeNames(element).every((name) => STYLED.has(name)) &&
    hasOnlyTags(layout, SPACER_TAGS) &&
    (layout.get(GROW)?.[0] ?? 0) > 0
  );
}

function childLayout(
  scope: Scope,
  element: AST.RegularElement,
): Layout | string {
  const { name } = element;
  if (GROUPED.has(name)) return `a ${name} child`;
  const styling = childStyling(element);
  if (styling == null) return "a child with a dynamic class or style";
  const child = resolved(scope.table, name, tokensOf(scope, styling));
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
  scope: Scope,
  element: AST.RegularElement,
  isColumn: boolean,
): string | null {
  const layout = childLayout(scope, element);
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
  scope: Scope,
  element: AST.RegularElement,
): "text" | "icon" | null {
  const isText = TEXTS.has(element.name);
  if (!isText && element.name !== "sn-icon") return null;
  const layout = childLayout(scope, element);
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

function isIconButton(scope: Scope, element: AST.RegularElement): boolean {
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
    leafKind(scope, icon) === "icon"
  );
}

function spacerGrowth(layout: Layout): number {
  return (layout.get(BASIS)?.[1] ?? 0) === 0 ? (layout.get(GROW)?.[0] ?? 0) : 0;
}

function isNativeStack(
  scope: Scope,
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
    const role = nativeRole(scope, child, isRow, isNativeChild);
    if (role == null || (typeof role === "number" && !isFilling)) return false;
    if (typeof role === "number") growths.add(role);
  }
  return growths.size <= 1;
}

function nativeRole(
  scope: Scope,
  child: AST.RegularElement,
  isRow: boolean,
  isNativeChild: NativeChild,
): number | "fixed" | "flexible" | null {
  const layout = childLayout(scope, child);
  if (isRow && typeof layout !== "string" && isSpacer(child, layout)) {
    const growth = spacerGrowth(layout);
    return growth > 0 ? growth : null;
  }
  if (isRow && (isCheckboxLabel(child) || isIconButton(scope, child)))
    return "fixed";
  const kind = leafKind(scope, child);
  if (kind === "icon") return "fixed";
  if (kind === "text" || (boxes.has(child.name) && isNativeChild(child)))
    return "flexible";
  return null;
}

function canFillWithoutWidth(
  scope: Scope,
  element: AST.RegularElement,
  stack: Stack,
): boolean {
  if (stack.items !== "native") return true;
  for (const node of element.fragment.nodes) {
    if (node.type !== "RegularElement") continue;
    const layout = childLayout(scope, node);
    if (typeof layout !== "string" && isSpacer(node, layout)) return true;
  }
  return false;
}

function stackOf(
  scope: Scope,
  element: AST.RegularElement,
  classes: string,
  isNativeChild: NativeChild,
): Stack | string {
  const flow: Array<AST.RegularElement> = [];
  const content = listElements(element.fragment, flow);
  if (content != null) return content;
  const container = resolved(scope.table, element.name, classes);
  if (container == null) return "classes that don't resolve statically";
  const layers = flow.filter((child) => isPositioned(scope, child));
  const reason = containerReason(
    container.layout,
    layers.length > 0,
    attributeNames(element),
  );
  if (reason != null) return reason;
  if (layers.some((layer) => !isLayer(scope, layer)))
    return "an absolute child that doesn't cover the container";
  const stack = axisOf(container.layout);
  if (typeof stack === "string") return stack;
  for (const child of flow) {
    if (layers.includes(child)) continue;
    const refusal = childOf(scope, child, stack.tag === COLUMN);
    if (refusal != null) return refusal;
  }
  return layers.length === 0 &&
    isNativeStack(scope, container.layout, stack, flow, isNativeChild)
    ? { ...stack, items: "native" }
    : stack;
}

function isSelected(subjects: Subjects, tokens: Array<string>): boolean {
  const present = new Set(tokens);
  return subjects.some((subject) => subject.every((name) => present.has(name)));
}

function isSelectedBy(
  subjects: Array<Subject>,
  element: AST.RegularElement,
  tokens: Array<string>,
): boolean {
  return isSelected(
    subjects
      .filter(({ tag }) => tag == null || tag === element.name)
      .map(({ classes }) => classes),
    tokens,
  );
}

function isShape(
  scope: Scope,
  element: AST.RegularElement,
  styling: Styling | string,
): boolean {
  if (
    typeof styling === "string" ||
    styling.classes == null ||
    styling.style != null ||
    element.name !== "div" ||
    !isEmpty(element)
  )
    return false;
  const tokens = classList(styling.classes);
  const names = attributeNames(element);
  const isRelative = names.includes(CONTAINER_FRAME);
  if (
    isSelected(scope.globals, tokens) ||
    isSelectedBy(scope.sheet.tagged, element, tokens) ||
    names.some(
      (name) =>
        (FRAMING_ATTRIBUTES.has(name) && name !== CONTAINER_FRAME) ||
        name.startsWith("on"),
    )
  )
    return false;
  const shape = resolved(scope.base, element.name, styling.classes);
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

function isDropped(
  single: Resolved | null,
  isNative: boolean,
  canDropFullWidth: boolean,
): boolean | null {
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
  if (isContainerOnly || isFilling) return true;
  return hasAnyTag(single.layout, CONTAINER_TAGS) ? null : false;
}

function pieceOf(declarations: Array<Declaration>): Resolved | null {
  const { rules } = styleRules(declarations, { order: 0 });
  return resolved(
    { tokens: { piece: rules }, statics: {}, breakpoints: [] },
    "div",
    "piece",
  );
}

function declarationPiece(
  scope: Scope,
  declaration: AST.CSS.Declaration,
): Resolved | null {
  const known = scope.declarations.get(declaration);
  if (known !== undefined) return known;
  const piece = pieceOf(
    parseDeclarations(scope.source.slice(declaration.start, declaration.end)),
  );
  scope.declarations.set(declaration, piece);
  return piece;
}

function isMatched(rule: SheetRule, tokens: ReadonlySet<string>): boolean {
  return rule.selectors.some((selector) =>
    selector.every((name) => tokens.has(name)),
  );
}

type Verdict = (single: Resolved | null) => boolean | null;

function keptClasses(
  scope: Scope,
  tokens: Array<string>,
  verdict: Verdict,
): Array<string> | null {
  const classes: Array<string> = [];
  for (const token of tokens) {
    const isNamed = scope.named.has(token);
    if (isNamed && scope.base.tokens[token] == null) {
      classes.push(token);
      continue;
    }
    const isDropping = verdict(resolved(scope.base, "div", token));
    if (isDropping == null || (isNamed && isDropping)) return null;
    if (!isDropping) classes.push(token);
  }
  return classes;
}

function droppedOf(
  scope: Scope,
  rule: SheetRule,
  verdict: Verdict,
): Set<number> | null {
  const dropped = new Set<number>();
  for (const [index, declaration] of rule.declarations.entries()) {
    const isDropping = verdict(declarationPiece(scope, declaration));
    if (isDropping == null) return null;
    if (isDropping) dropped.add(index);
  }
  return dropped;
}

function keptDrops(
  scope: Scope,
  tokens: Array<string>,
  verdict: Verdict,
): Map<SheetRule, ReadonlySet<number>> | null {
  const present = new Set(tokens);
  const drops = new Map<SheetRule, ReadonlySet<number>>();
  for (const rule of scope.sheet.simple) {
    if (!isMatched(rule, present)) continue;
    const dropped = droppedOf(scope, rule, verdict);
    if (dropped == null) return null;
    if (dropped.size > 0) drops.set(rule, dropped);
  }
  return drops;
}

function keptStyle(style: string, verdict: Verdict): string | null {
  const parts: Array<string> = [];
  for (const part of splitOutside(style, ";")) {
    const isDropping = verdict(pieceOf(parseDeclarations(part)));
    if (isDropping == null) return null;
    if (!isDropping) parts.push(part);
  }
  return parts.join("; ");
}

function keptOf(
  scope: Scope,
  styling: Styling,
  isNative: boolean,
  canDropFullWidth: boolean,
): Kept | null {
  const verdict: Verdict = (single) =>
    isDropped(single, isNative, canDropFullWidth);
  const tokens = classList(styling.classes);
  const classes = keptClasses(scope, tokens, verdict);
  const drops = keptDrops(scope, tokens, verdict);
  if (classes == null || drops == null) return null;
  if (styling.style == null) return { classes, style: null, drops };
  const style = keptStyle(styling.style, verdict);
  return style == null ? null : { classes, style, drops };
}

type Writer = { source: string; output: MagicString; isProduction: boolean };

type Visit = {
  verdicts: Array<LoweringVerdict>;
  nested: Set<AST.RegularElement>;
  listed: Set<AST.RegularElement>;
  lowerings: Map<AST.RegularElement, Lowering>;
  shapes: Array<AST.RegularElement>;
};

function renamed(
  { source, output, isProduction }: Writer,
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

function replaced(
  { source, output }: Writer,
  attribute: AST.Attribute,
  value: string,
): void {
  if (value === "") {
    output.remove(
      attribute.start - (source[attribute.start - 1] === " " ? 1 : 0),
      attribute.end,
    );
    return;
  }
  const quote = value.includes('"') ? "'" : '"';
  output.overwrite(
    attribute.start,
    attribute.end,
    `${attribute.name}=${quote}${value}${quote}`,
  );
}

function rewrite(
  writer: Writer,
  element: AST.RegularElement,
  stack: Stack,
  kept: Styling,
): void {
  const nameStart = element.start + 1;
  renamed(writer, element, stack.tag);
  for (const attribute of element.attributes) {
    if (attribute.type !== "Attribute" || !STYLED.has(attribute.name)) continue;
    const value = attribute.name === "class" ? kept.classes : kept.style;
    if (value != null) replaced(writer, attribute, value);
  }
  const justify = stack.justify == null ? "" : ` boxjustify="${stack.justify}"`;
  writer.output.appendLeft(
    nameStart + element.name.length,
    ` spacing={${String(stack.spacing)}} alignment="${stack.alignment}" boxitems="${stack.items}"${justify}`,
  );
}

function loweringOf(
  scope: Scope,
  element: AST.RegularElement,
  styling: Styling | string,
  isNested = false,
  isListed = false,
): string | Lowering {
  if (typeof styling === "string") return styling;
  if (styling.classes == null && styling.style == null) return "no classes";
  const tokens = classList(styling.classes);
  if (isSelected(scope.globals, tokens))
    return "a global stylesheet rule selects it";
  if (isSelectedBy(scope.sheet.tagged, element, tokens))
    return "a stylesheet rule selects it by tag";
  if (isSelectedBy(scope.sheet.complex, element, tokens))
    return "a stylesheet rule the build can't resolve selects it";
  if (scope.refused.has(element)) return SHARED_RULE;
  const stack = stackOf(scope, element, tokensOf(scope, styling), (child) => {
    const lowering = loweringOf(scope, child, stylingOf(child));
    const layout = layoutOf(scope, child);
    return (
      typeof lowering !== "string" &&
      lowering.stack.items === "native" &&
      layout != null &&
      unitOf(layout, WIDTH) === FIT_CONTENT
    );
  });
  if (typeof stack === "string") return stack;
  const kept = keptOf(
    scope,
    styling,
    isNested && stack.items === "native",
    isListed && canFillWithoutWidth(scope, element, stack),
  );
  return kept == null
    ? "classes that mix container and box styles"
    : { stack, kept };
}

function lowerElement(
  scope: Scope,
  element: AST.RegularElement,
  context: Visit,
): void {
  const styling = stylingOf(element);
  const lowering = loweringOf(
    scope,
    element,
    styling,
    context.nested.has(element),
    context.listed.has(element),
  );
  const isLowered = typeof lowering !== "string";
  const isShaped = !isLowered && isShape(scope, element, styling);
  const given = typeof styling === "string" ? null : styling;
  context.verdicts.push({
    start: element.start,
    name: element.name,
    classes: given?.classes ?? null,
    style: given?.style ?? null,
    reason: isLowered || isShaped ? null : lowering,
  });
  if (isShaped) context.shapes.push(element);
  if (!isLowered) return;
  context.lowerings.set(element, lowering);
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
  scope: Scope,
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
      lowerElement(scope, node, context);
    for (const nested of nestedFragments(node))
      visit(
        scope,
        nested,
        context,
        isElement ? node.name : parent,
        hostOf(node, host),
      );
  }
}

type Carrier = { element: TemplateNode; tokens: ReadonlySet<string> | null };

function carriedTokens(
  element: AST.RegularElement | AST.SvelteElement,
): Set<string> | null {
  const tokens = new Set<string>();
  for (const attribute of element.attributes) {
    if (attribute.type === "SpreadAttribute") return null;
    if (attribute.type === "ClassDirective") tokens.add(attribute.name);
    if (attribute.type !== "Attribute" || attribute.name !== "class") continue;
    const text = textOf(attribute.value);
    if (text == null) return null;
    for (const token of classList(text)) tokens.add(token);
  }
  return tokens;
}

function carriersOf(
  fragment: AST.Fragment,
  carriers: Array<Carrier>,
): Array<Carrier> {
  for (const node of fragment.nodes) {
    if (node.type === "RegularElement" || node.type === "SvelteElement")
      carriers.push({ element: node, tokens: carriedTokens(node) });
    for (const nested of nestedFragments(node)) carriersOf(nested, carriers);
  }
  return carriers;
}

function conflictsOfRule(
  rule: SheetRule,
  carriers: Array<Carrier>,
  lowerings: Map<AST.RegularElement, Lowering>,
): Array<AST.RegularElement> {
  const drops = new Set<string>();
  const lowered: Array<AST.RegularElement> = [];
  for (const { element, tokens } of carriers) {
    if (tokens != null && !isMatched(rule, tokens)) continue;
    const lowering =
      element.type === "RegularElement" ? lowerings.get(element) : undefined;
    if (lowering != null && element.type === "RegularElement")
      lowered.push(element);
    drops.add([...(lowering?.kept.drops.get(rule) ?? [])].join(" "));
  }
  return drops.size > 1 ? lowered : [];
}

function conflictsOf(
  sheet: Sheet,
  carriers: Array<Carrier>,
  lowerings: Map<AST.RegularElement, Lowering>,
): Array<AST.RegularElement> {
  return sheet.simple.flatMap((rule) =>
    conflictsOfRule(rule, carriers, lowerings),
  );
}

function rewrittenRules(
  scope: Scope,
  writer: Writer,
  context: Visit,
): Set<AST.CSS.Rule> {
  const removed = new Set<AST.CSS.Rule>();
  const rewritten = new Set<SheetRule>();
  for (const { kept } of context.lowerings.values())
    for (const [rule, dropped] of kept.drops) {
      if (rewritten.has(rule)) continue;
      rewritten.add(rule);
      const declarations = rule.declarations
        .filter((_, index) => !dropped.has(index))
        .map(({ start, end }) => `${scope.source.slice(start, end).trim()};`);
      if (declarations.length === 0) {
        writer.output.remove(rule.node.start, rule.node.end);
        removed.add(rule.node);
      } else
        writer.output.overwrite(
          rule.node.block.start,
          rule.node.block.end,
          `{ ${declarations.join(" ")} }`,
        );
    }
  return removed;
}

function written(scope: Scope, writer: Writer, context: Visit): void {
  const removed = rewrittenRules(scope, writer, context);
  const remaining = new Set<string>();
  for (const [node, names] of scope.sheet.names)
    if (!removed.has(node)) for (const name of names) remaining.add(name);
  for (const [element, { stack, kept }] of context.lowerings)
    rewrite(writer, element, stack, {
      classes: kept.classes
        .filter(
          (token) =>
            !scope.named.has(token) ||
            remaining.has(token) ||
            scope.base.tokens[token] != null,
        )
        .join(" "),
      style: kept.style,
    });
  for (const element of context.shapes) renamed(writer, element, SHAPE);
}

function sheetTokens(
  css: string,
  filename: string,
): Record<string, Array<Rule>> {
  try {
    return compileStylesheet(css, filename).tokens;
  } catch {
    return {};
  }
}

function collectStyle(
  element: AST.RegularElement,
  styles: Record<string, Array<Rule>>,
): void {
  for (const attribute of element.attributes) {
    if (attribute.type !== "Attribute" || attribute.name !== "style") continue;
    const text = textOf(attribute.value) ?? "";
    const key = styleKey(text);
    if (key !== "")
      styles[styleToken(key)] = inlineOrdered(fixedStyle(text).rules);
  }
}

function collectStyles(
  fragment: AST.Fragment,
  styles: Record<string, Array<Rule>>,
): Record<string, Array<Rule>> {
  for (const node of fragment.nodes) {
    if (node.type === "RegularElement") collectStyle(node, styles);
    for (const nested of nestedFragments(node)) collectStyles(nested, styles);
  }
  return styles;
}

function visited(scope: Scope, root: AST.Root): Visit {
  const context: Visit = {
    verdicts: [],
    nested: new Set(),
    listed: new Set(),
    lowerings: new Map(),
    shapes: [],
  };
  visit(scope, root.fragment, context);
  return context;
}

function scopeOf(
  source: string,
  root: AST.Root,
  table: ClassTable,
  filename = "",
  globals: Subjects = [],
): Scope {
  const { global, sheet } = subjectsOf(root);
  const tagged: Array<Rule> = [];
  for (const { tag, declarations } of sheet.bare)
    tagged.push(
      ...styleRules(
        declarations.flatMap(({ start, end }) =>
          parseDeclarations(source.slice(start, end)),
        ),
        { order: SHEET_ORDER, only: [tag] },
      ).rules,
    );
  const named = new Set<string>();
  for (const names of sheet.names.values())
    for (const name of names) named.add(name);
  const sheets = [
    Object.fromEntries([...named].map((name) => [name, []])),
    collectStyles(root.fragment, {}),
    tagged.length === 0 ? {} : { [SCOPE_CLASS]: tagged },
  ];
  if (root.css != null)
    sheets.push(sheetTokens(root.css.content.styles, filename));
  return {
    table: withSheets(table, sheets),
    base: table,
    sheet,
    globals: [...globals, ...global],
    named,
    refused: new Set(),
    declarations: new Map(),
    source,
    scoped: tagged.length === 0 ? "" : SCOPE_CLASS,
  };
}

export function componentTable(
  source: string,
  table: ClassTable,
  filename?: string,
): ClassTable {
  const root = parseMarkup(source, filename);
  return root == null ? table : scopeOf(source, root, table, filename).table;
}

function lowered(
  source: string,
  table: ClassTable,
  filename: string | undefined,
  globals: Subjects,
  isProduction: boolean,
): { output: MagicString; verdicts: Array<LoweringVerdict> } {
  const output = new MagicString(source);
  const root = parseMarkup(source, filename);
  if (root == null) return { output, verdicts: [] };
  const scope = scopeOf(source, root, table, filename, globals);
  const { sheet } = scope;
  const carriers =
    sheet.simple.length === 0 ? [] : carriersOf(root.fragment, []);
  let context = visited(scope, root);
  let refused = conflictsOf(sheet, carriers, context.lowerings);
  while (refused.length > 0) {
    for (const element of refused) scope.refused.add(element);
    context = visited(scope, root);
    refused = conflictsOf(sheet, carriers, context.lowerings);
  }
  written(scope, { source, output, isProduction }, context);
  return { output, verdicts: context.verdicts };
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
