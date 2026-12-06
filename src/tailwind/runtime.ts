export type Attributes = Record<string, unknown>;
export type Operator =
  | "+"
  | "-"
  | "*"
  | "/"
  | "min"
  | "max"
  | "clamp"
  | "round"
  | "roundToNearestPixel"
  | "fontScale"
  | "fontSize"
  | "pixelRatio"
  | "hairlineWidth"
  | "viewportWidth"
  | "viewportHeight"
  | "insetTop"
  | "insetRight"
  | "insetBottom"
  | "insetLeft";
export type Call = { op: Operator; args: Array<Expression> };
export type Expression = number | Call;
export type Step = {
  child?: true;
  tags?: Array<string>;
  classes: Array<string>;
};
type Ancestor = { tag: string; classes: ReadonlySet<string> };
export type Rule = {
  when?: Array<string>;
  only?: Array<string>;
  important?: boolean;
  dynamic?: boolean;
  with?: Array<string>;
  context?: Array<Step>;
  order: number;
  attrs: Attributes;
};
export type ClassTable = {
  tokens: Record<string, Array<Rule>>;
  statics: Record<string, Attributes>;
  breakpoints: Array<number>;
  base?: Array<Rule>;
};
export type State = {
  dark: boolean;
  width: number;
  height: number;
  reduceMotion: boolean;
  rtl: boolean;
  disabled: boolean;
  platform: string;
  idiom: string;
  increaseContrast: boolean;
  insets: Record<"top" | "right" | "bottom" | "left", number>;
  pixelRatio: number;
  fontScale: number;
  containers: Record<string, number>;
  ancestors?: Array<Ancestor>;
};
export type Resolution = {
  attrs: Attributes;
  reactive: boolean;
  contextual: boolean;
  signature: string;
  unmatched: Array<string>;
  misplaced: Array<string>;
};

const EMPTY: ClassTable = { tokens: {}, statics: {}, breakpoints: [] };

const registry: {
  classes: ClassTable;
  sheets: Map<string, Record<string, Array<Rule>>>;
  table: ClassTable;
  contextual: boolean;
} = { classes: EMPTY, sheets: new Map(), table: EMPTY, contextual: false };

export function withSheets(
  classes: ClassTable,
  sheets: Iterable<Record<string, Array<Rule>>>,
): ClassTable {
  const tokens: Record<string, Array<Rule>> = { ...classes.tokens };
  let isMerged = false;
  for (const sheet of sheets) {
    isMerged = true;
    for (const [token, rules] of Object.entries(sheet))
      tokens[token] = [...(tokens[token] ?? []), ...rules];
  }
  if (!isMerged) return classes;
  const statics = Object.fromEntries(
    Object.entries(classes.statics).filter(([key]) =>
      key
        .slice(key.indexOf(" ") + 1)
        .split(/\s+/)
        .every((word) => classes.tokens[word] === tokens[word]),
    ),
  );
  return { ...classes, tokens, statics };
}

function merge(): void {
  const { classes, sheets } = registry;
  registry.contextual = false;
  for (const sheet of sheets.values())
    for (const rules of Object.values(sheet))
      registry.contextual ||= rules.some((rule) => rule.context != null);
  registry.table = withSheets(classes, sheets.values());
}

export function registerClasses(next: ClassTable): void {
  registry.classes = next;
  merge();
}

export function registerStyles(
  file: string,
  tokens: Record<string, Array<Rule>>,
): void {
  registry.sheets.set(file, tokens);
  merge();
}

type StyleMapping = { rules: Array<Rule>; problems: Array<string> };
type StyleMapper = (text: string) => StyleMapping;

export function styleKey(text: string): string {
  return text.trim().replaceAll(/\s+/g, " ");
}

const INLINE_ORDER = 1e15;
const INLINE_LIMIT = 500;
const inline: {
  mapper?: StyleMapper;
  fixed: Map<string, Array<Rule>>;
  mapped: Map<string, StyleMapping | null>;
} = { fixed: new Map(), mapped: new Map() };

export function registerInlineStyles(
  styles: Record<string, Array<Rule>>,
): void {
  for (const [text, rules] of Object.entries(styles))
    inline.fixed.set(text, rules);
  inline.mapped.clear();
}

export function registerStyleMapper(mapper: StyleMapper): void {
  inline.mapper = mapper;
  inline.mapped.clear();
}

export function styleToken(key: string): string {
  return `style:${key.replaceAll(/\s/g, "\u{1}")}`;
}

export function inlineOrdered(rules: Array<Rule>): Array<Rule> {
  return rules.map((rule) => ({ ...rule, order: INLINE_ORDER + rule.order }));
}

function inlineMapping(key: string): StyleMapping | null {
  if (inline.mapped.has(key)) return inline.mapped.get(key) ?? null;
  const fixed = inline.fixed.get(key);
  const mapped =
    fixed == null
      ? (inline.mapper?.(key) ?? null)
      : { rules: fixed, problems: [] };
  const mapping =
    mapped == null
      ? null
      : { problems: mapped.problems, rules: inlineOrdered(mapped.rules) };
  if (inline.mapped.size >= INLINE_LIMIT) inline.mapped.clear();
  inline.mapped.set(key, mapping);
  return mapping;
}

function inlineRules(token: string): Array<Rule> | undefined {
  if (!token.startsWith("style:")) return undefined;
  return inlineMapping(token.slice(6).replaceAll("\u{1}", " "))?.rules;
}

export function inlineToken(text: string): {
  token: string | null;
  problems: Array<string>;
} {
  const key = styleKey(text);
  if (key === "") return { token: null, problems: [] };
  const mapping = inlineMapping(key);
  if (mapping == null)
    return {
      token: null,
      problems: [
        `"${text}" wasn't compiled at build time, and the app doesn't include the style mapper. Import "@sveltenative/core/style" in the app's entry file.`,
      ],
    };
  return { token: styleToken(key), problems: mapping.problems };
}

export function hasContextRules(): boolean {
  return registry.contextual;
}

function isStepMatch(step: Step, ancestor: Ancestor): boolean {
  return (
    (step.tags == null || step.tags.includes(ancestor.tag)) &&
    step.classes.every((name) => ancestor.classes.has(name))
  );
}

function isInContext(
  steps: Array<Step>,
  ancestors: Array<Ancestor>,
  step = 0,
  from = 0,
): boolean {
  const current = steps[step];
  if (current == null) return true;
  if (current.child === true) {
    const parent = ancestors[from];
    return (
      parent != null &&
      isStepMatch(current, parent) &&
      isInContext(steps, ancestors, step + 1, from + 1)
    );
  }
  for (let index = from; index < ancestors.length; index++) {
    const ancestor = ancestors[index];
    if (
      ancestor != null &&
      isStepMatch(current, ancestor) &&
      isInContext(steps, ancestors, step + 1, index + 1)
    )
      return true;
  }
  return false;
}

export function classKey(tag: string, value: string): string {
  return `${tag} ${value}`;
}

const RUNTIME_OPERATORS: ReadonlySet<Operator> = new Set([
  "roundToNearestPixel",
  "fontScale",
  "pixelRatio",
  "hairlineWidth",
  "viewportWidth",
  "viewportHeight",
  "insetTop",
  "insetRight",
  "insetBottom",
  "insetLeft",
]);

function isExpression(value: unknown): value is Call {
  return (
    isPlain(value) && typeof value.op === "string" && Array.isArray(value.args)
  );
}

function isDynamic(expression: Expression): boolean {
  if (typeof expression === "number") return false;
  return (
    RUNTIME_OPERATORS.has(expression.op) ||
    expression.args.some((arg) => isDynamic(arg))
  );
}

export function hasDynamic(value: unknown): boolean {
  if (isExpression(value)) return isDynamic(value);
  if (Array.isArray(value)) return value.some((item) => hasDynamic(item));
  return (
    isPlain(value) && Object.values(value).some((item) => hasDynamic(item))
  );
}

export function arithmetic(op: Operator, values: Array<number>): number {
  const [first = 0, second = 0, third = 0] = values;
  switch (op) {
    case "+": {
      return first + second;
    }
    case "-": {
      return first - second;
    }
    case "*": {
      return first * second;
    }
    case "/": {
      return first / second;
    }
    case "min": {
      return Math.min(...values);
    }
    case "max": {
      return Math.max(...values);
    }
    case "clamp": {
      return Math.max(first, Math.min(second, third));
    }
    case "round": {
      return second !== 0 && values.length > 1
        ? Math.round(first / second) * second
        : Math.round(first);
    }
    default: {
      throw new Error(`${op} isn't arithmetic`);
    }
  }
}

const NAMED: Record<string, (state: State) => boolean> = {
  dark: (state) => state.dark,
  light: (state) => !state.dark,
  "reduce-motion": (state) => state.reduceMotion,
  motion: (state) => !state.reduceMotion,
  rtl: (state) => state.rtl,
  ltr: (state) => !state.rtl,
  disabled: (state) => state.disabled,
  enabled: (state) => !state.disabled,
  native: () => true,
  web: () => false,
  "contrast:more": (state) => state.increaseContrast,
  "contrast:less": () => false,
  "orientation:landscape": (state) => state.width > state.height,
  "orientation:portrait": (state) => state.width <= state.height,
};

function isContainerSatisfied(condition: string, state: State): boolean {
  const [, name = "", test = ""] = condition.split(":", 3);
  const width = state.containers[name];
  if (width == null) return false;
  if (test.startsWith(">=")) return width >= Number(test.slice(2));
  return width < Number(test.slice(1));
}

function isSatisfied(condition: string, state: State): boolean {
  if (condition.startsWith("container:"))
    return isContainerSatisfied(condition, state);
  if (condition.startsWith("platform:"))
    return state.platform === condition.slice("platform:".length);
  if (condition.startsWith("idiom:"))
    return state.idiom === condition.slice("idiom:".length);
  if (condition.startsWith(">="))
    return state.width >= Number(condition.slice(2));
  if (condition.startsWith("<"))
    return state.width < Number(condition.slice(1));
  return NAMED[condition]?.(state) ?? false;
}

const INPUTS: Partial<Record<Operator, (state: State) => number>> & {
  pixelRatio: (state: State) => number;
} = {
  fontScale: (state) => state.fontScale,
  pixelRatio: (state) => state.pixelRatio,
  viewportWidth: (state) => state.width,
  viewportHeight: (state) => state.height,
  insetTop: (state) => state.insets.top,
  insetRight: (state) => state.insets.right,
  insetBottom: (state) => state.insets.bottom,
  insetLeft: (state) => state.insets.left,
};

function evaluate(expression: Expression, state: State): number {
  if (typeof expression === "number") return expression;
  const values = expression.args.map((arg) => evaluate(arg, state));
  const [first = 0] = values;
  const input = INPUTS[expression.op];
  if (input != null) return input(state);
  switch (expression.op) {
    case "fontSize": {
      return 16;
    }
    case "hairlineWidth": {
      return 1 / state.pixelRatio;
    }
    case "roundToNearestPixel": {
      return Math.round(first * state.pixelRatio) / state.pixelRatio;
    }
    default: {
      return arithmetic(expression.op, values);
    }
  }
}

function withFontSize(value: unknown, size: unknown): unknown {
  if (isExpression(value)) {
    if (value.op === "fontSize") return size;
    const args = value.args.map((arg) => withFontSize(arg, size) as Expression);
    return args.every((arg) => typeof arg === "number") &&
      !RUNTIME_OPERATORS.has(value.op)
      ? Number(arithmetic(value.op, args).toFixed(4))
      : { op: value.op, args };
  }
  if (Array.isArray(value))
    return value.map((item) => withFontSize(item, size));
  if (isPlain(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        withFontSize(item, size),
      ]),
    );
  return value;
}

function isPlain(value: unknown): value is Attributes {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function settle(value: unknown, state: State): unknown {
  if (isExpression(value)) return evaluate(value, state);
  if (Array.isArray(value)) return value.map((item) => settle(item, state));
  if (isPlain(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, settle(item, state)]),
    );
  return value;
}

function settleAll(attrs: Attributes, state: State): Attributes {
  return Object.fromEntries(
    Object.entries(attrs).map(([key, value]) => [key, settle(value, state)]),
  );
}

function isMergeable(value: unknown): value is Attributes {
  return isPlain(value) && !isExpression(value);
}

function deepMerge(base: Attributes, extra: Attributes): Attributes {
  const merged: Attributes = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const current = merged[key];
    merged[key] =
      isMergeable(current) && isMergeable(value)
        ? deepMerge(current, value)
        : value;
  }
  return merged;
}

function apply(target: Attributes, attrs: Attributes): void {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null) Reflect.deleteProperty(target, key);
    else
      target[key] =
        isMergeable(value) && isMergeable(target[key])
          ? deepMerge(target[key], value)
          : value;
  }
}

const STOPS = ["from", "via", "to"] as const;
const DEFAULT_LOCATIONS: Record<string, number> = { from: 0, via: 0.5, to: 1 };

function gradientOf(
  stops: Attributes,
  direction: Attributes,
): Attributes | null {
  const linear: Array<{ color: string; location: number }> = [];
  for (const role of STOPS) {
    const stop = stops[role];
    if (!isPlain(stop) || typeof stop.color !== "string") continue;
    const location =
      typeof stop.location === "number"
        ? stop.location
        : (DEFAULT_LOCATIONS[role] ?? 0);
    linear.push({ color: stop.color, location });
  }
  return linear.length > 0
    ? { linear, start: direction.start, end: direction.end }
    : null;
}

const MASK_EDGES: ReadonlyArray<[string, number]> = [
  ["top", 0],
  ["right", 90],
  ["bottom", 180],
  ["left", 270],
];

function maskStop(value: unknown, color: string, location: number): Attributes {
  const own = isPlain(value) ? value : {};
  const stop: Attributes = {
    color: typeof own.color === "string" ? own.color : color,
  };
  if (typeof own.location === "number") stop.location = own.location;
  else if (own.offset != null) stop.offset = own.offset;
  else stop.location = location;
  return stop;
}

function maskStops(part: Attributes): Array<Attributes> {
  return [maskStop(part.from, "#000000", 0), maskStop(part.to, "#00000000", 1)];
}

function maskOf(mask: unknown): Attributes {
  if (!isPlain(mask)) return {};
  const layers = [...edgeMasks(mask), ...shapedMasks(mask)];
  return layers.length > 0 ? { mask: layers } : {};
}

function edgeMasks(mask: Attributes): Array<Attributes> {
  const layers: Array<Attributes> = [];
  for (const [edge, angle] of MASK_EDGES) {
    const part = mask[edge];
    if (isPlain(part) && part.on === true)
      layers.push({ linear: maskStops(part), angle });
  }
  return layers;
}

function shapedMasks(mask: Attributes): Array<Attributes> {
  const layers: Array<Attributes> = [];
  const { linear, radial } = mask;
  if (isPlain(linear) && linear.on === true)
    layers.push({
      linear: maskStops(linear),
      angle: typeof linear.angle === "number" ? linear.angle : 0,
    });
  if (isPlain(radial) && radial.on === true) {
    const layer: Attributes = { radial: maskStops(radial) };
    for (const key of ["shape", "size", "center"])
      if (radial[key] != null) layer[key] = radial[key];
    layers.push(layer);
  }
  return layers;
}

function borderOf(widths: Attributes, color: unknown): Attributes | null {
  const isDrawn = Object.values(widths).some((width) => width !== 0);
  if (!isDrawn) return null;
  const border: Attributes = { width: widths };
  if (typeof color === "string") border.color = color;
  return border;
}

function faded(color: string, alpha: unknown): string {
  if (typeof alpha !== "number" || !color.startsWith("#")) return color;
  const own = color.length === 9 ? Number.parseInt(color.slice(7), 16) : 255;
  const byte = Math.round(own * alpha)
    .toString(16)
    .padStart(2, "0");
  return color.slice(0, 7) + (byte === "ff" ? "" : byte);
}

function shadowLayers(
  layers: unknown,
  color: unknown,
  alpha?: unknown,
): Array<unknown> {
  if (!Array.isArray(layers)) return [];
  if (typeof color !== "string") return layers;
  return layers.map((layer: unknown) =>
    isPlain(layer) ? { ...layer, color: faded(color, alpha) } : layer,
  );
}

export const composed: Readonly<Record<string, string>> = {
  $borderWidth: "border",
  $borderColor: "border",
  $ringWidth: "ring",
  $ringColor: "ring",
  $shadowColor: "boxshadow",
  $shadowAlpha: "boxshadow",
  $boxShadow: "boxshadow",
  $insetShadow: "boxshadow",
  $insetShadowColor: "boxshadow",
  $insetShadowAlpha: "boxshadow",
  $insetRing: "boxshadow",
  $insetRingColor: "boxshadow",
  $stop: "background",
  $direction: "background",
  $backdrop: "background",
  $mask: "mask",
  $layout: "boxstyle",
};

const UNSET_WHEN_FALSE = new Set(["hidden", "removed"]);

function finish(output: Attributes): Attributes {
  const result = compose(output);
  const inherited = composable(output);
  for (const state of ["pressed", "hovered"] as const) {
    const feedback = result[state];
    if (isPlain(feedback)) result[state] = finishState(feedback, inherited);
  }
  return Object.fromEntries(
    Object.entries(result).filter(
      ([key, value]) => value !== false || !UNSET_WHEN_FALSE.has(key),
    ),
  );
}

function composable(attrs: Attributes): Attributes {
  return Object.fromEntries(
    Object.entries(attrs).filter(([key]) => key.startsWith("$")),
  );
}

function finishState(feedback: Attributes, inherited: Attributes): Attributes {
  const own = composable(feedback);
  const result: Attributes = Object.fromEntries(
    Object.entries(feedback).filter(([key]) => !key.startsWith("$")),
  );
  const targets = new Set(
    Object.keys(own).flatMap((key) =>
      key === "$layout" ? [] : (composed[key] ?? []),
    ),
  );
  if (targets.size > 0) {
    const layered = compose({ ...inherited, ...own });
    for (const target of targets) {
      const value = layered[target];
      if (value !== undefined) result[target] = value;
    }
  }
  const duration = own.$duration ?? inherited.$duration;
  const easing = own.$easing ?? inherited.$easing;
  if (typeof duration === "number")
    result.animation = isPlain(easing) ? { ...easing, duration } : { duration };
  return result;
}

function compose(output: Attributes): Attributes {
  const {
    $borderWidth,
    $borderColor,
    $ringWidth,
    $ringColor,
    $shadowColor,
    $shadowAlpha,
    $boxShadow,
    $insetShadow,
    $insetShadowColor,
    $insetShadowAlpha,
    $insetRing,
    $insetRingColor,
    $stop,
    $direction,
    $backdrop,
    $mask,
    $duration,
    $easing,
    $layout,
    ...rest
  } = output;
  const result: Attributes = { ...rest, ...maskOf($mask) };
  if (isPlain($borderWidth))
    result.border = borderOf($borderWidth, $borderColor);
  if (typeof $ringWidth === "number" && $ringWidth > 0)
    result.ring =
      typeof $ringColor === "string"
        ? { width: $ringWidth, color: $ringColor }
        : { width: $ringWidth };
  if (
    [$insetShadow, $insetRing, $boxShadow].some((layers) =>
      Array.isArray(layers),
    )
  ) {
    const layers = [
      ...shadowLayers($insetShadow, $insetShadowColor, $insetShadowAlpha),
      ...shadowLayers($insetRing, $insetRingColor),
      ...shadowLayers($boxShadow, $shadowColor, $shadowAlpha),
    ];
    result.boxshadow = layers.length > 0 ? layers : false;
  }
  if (isPlain($stop) && isPlain($direction)) {
    const gradient = gradientOf($stop, $direction);
    if (gradient != null) result.background = gradient;
  }
  if (typeof $backdrop === "string") result.background = $backdrop;
  if (isPlain($layout)) result.boxstyle = layoutOf($layout);
  return result;
}

function layoutOf(segments: Attributes): Array<unknown> {
  const sorted = Object.values(segments)
    .filter((segment) => Array.isArray(segment))
    .toSorted(
      (a: Array<number>, b: Array<number>) => (a[0] ?? 0) - (b[0] ?? 0),
    );
  return sorted.flat();
}

type Parsed = Omit<Resolution, "attrs" | "signature"> & {
  rules: Array<Rule>;
  outputs: Map<string, Attributes>;
  names?: ReadonlySet<string>;
};

const parsedTables = new WeakMap<ClassTable, Map<string, Parsed>>();

const scopeClass = /^svelte-[a-z0-9]+$/;

function isUtility(next: ClassTable, token: string): boolean {
  return (
    !scopeClass.test(token) &&
    !token.startsWith("style:") &&
    next.tokens[token] === registry.classes.tokens[token]
  );
}

function addToken(
  parsed: Parsed,
  {
    next,
    tag,
    token,
    words,
  }: { next: ClassTable; tag: string; token: string; words: Set<string> },
): void {
  const rules = next.tokens[token] ?? inlineRules(token);
  if (rules == null) {
    if (!scopeClass.test(token) && !token.startsWith("style:"))
      parsed.unmatched.push(token);
    return;
  }
  const applicable = rules.filter(
    (rule) => rule.only == null || rule.only.includes(tag),
  );
  if (applicable.length === 0 && isUtility(next, token))
    parsed.misplaced.push(token);
  const paired = applicable.filter(
    (rule) => rule.with?.every((word) => words.has(word)) ?? true,
  );
  parsed.reactive ||= paired.some(
    (rule) => rule.when != null || rule.dynamic === true,
  );
  parsed.contextual ||= paired.some((rule) => rule.context != null);
  parsed.rules.push(...paired);
}

function parse(next: ClassTable, tag: string, value: string): Parsed {
  let cache = parsedTables.get(next);
  if (cache == null || cache.size > 1000) {
    cache = new Map();
    parsedTables.set(next, cache);
  }
  const key = classKey(tag, value);
  const cached = cache.get(key);
  if (cached != null) return cached;
  const parsed: Parsed = {
    rules: [],
    reactive: false,
    contextual: false,
    unmatched: [],
    misplaced: [],
    outputs: new Map(),
  };
  const words = new Set(value.split(/\s+/));
  for (const token of words)
    if (token !== "") addToken(parsed, { next, tag, token, words });
  if (next.base && parsed.rules.some((rule) => "$borderWidth" in rule.attrs)) {
    parsed.rules.unshift(...next.base);
    parsed.reactive ||= next.base.some((rule) => rule.when != null);
  }
  cache.set(key, parsed);
  return parsed;
}

export function resolveClasses(
  next: ClassTable,
  tag: string,
  value: string,
  given: State | (() => State),
): Resolution {
  const statics = next.statics[classKey(tag, value)];
  if (statics != null)
    return {
      attrs: statics,
      reactive: false,
      contextual: false,
      signature: "",
      unmatched: [],
      misplaced: [],
    };
  const state = typeof given === "function" ? given() : given;
  const parsed = parse(next, tag, value);
  const { reactive, contextual, unmatched, misplaced, outputs } = parsed;
  const { active, queried, signature, isDynamic } = activeRules(parsed, state);
  const known = isDynamic ? undefined : outputs.get(signature);
  if (known != null)
    return {
      attrs: known,
      reactive,
      contextual,
      signature,
      unmatched,
      misplaced,
    };
  const finished = layered(active, queried);
  const attrs = withFontSize(
    finished,
    isExpression(finished.size) || typeof finished.size === "number"
      ? finished.size
      : 16,
  ) as Attributes;
  if (isDynamic)
    return {
      attrs: settleAll(attrs, state),
      reactive,
      contextual,
      signature,
      unmatched,
      misplaced,
    };
  outputs.set(signature, attrs);
  return { attrs, reactive, contextual, signature, unmatched, misplaced };
}

type Query = { when: Array<string>; layout: Attributes };

function layered(active: Array<Rule>, queried: Array<Rule>): Attributes {
  const actives = new Set(active);
  const queries = new Set(queried);
  const ordered = [...new Set([...active, ...queried])].toSorted(
    (a, b) =>
      Number(a.important ?? false) - Number(b.important ?? false) ||
      a.order - b.order,
  );
  const output: Attributes = {};
  const found: Array<Query> = [];
  for (const rule of ordered) {
    const { $layout, ...rest } = rule.attrs;
    if (isQueried(rule)) {
      if (actives.has(rule)) apply(output, rest);
      if (queries.has(rule) && isPlain($layout))
        found.push({ when: containerConditions(rule), layout: { ...$layout } });
    } else {
      apply(output, rule.attrs);
      if (isPlain($layout)) override(found, $layout);
    }
  }
  const finished = finish(output);
  const boxqueries = found
    .filter((query) => Object.keys(query.layout).length > 0)
    .map((query) => ({ when: query.when, style: layoutOf(query.layout) }));
  if (boxqueries.length > 0) finished.boxqueries = boxqueries;
  return finished;
}

function override(queries: Array<Query>, layout: Attributes): void {
  const keys = Object.keys(layout);
  for (const query of queries)
    for (const key of keys) Reflect.deleteProperty(query.layout, key);
}

function isContainerCondition(condition: string): boolean {
  return condition.startsWith("container:");
}

function containerConditions(rule: Rule): Array<string> {
  return (
    rule.when?.filter((condition) => isContainerCondition(condition)) ?? []
  );
}

function isQueried(rule: Rule): boolean {
  return (
    rule.attrs.$layout != null &&
    (rule.when?.some((condition) => isContainerCondition(condition)) ?? false)
  );
}

function matchOf(
  rule: Rule,
  state: State,
): { isActive: boolean; isQuery: boolean } {
  const isMatched =
    rule.when == null ||
    rule.when.every((condition) => isSatisfied(condition, state));
  const isQuery =
    isQueried(rule) &&
    (rule.when ?? []).every(
      (condition) =>
        isContainerCondition(condition) || isSatisfied(condition, state),
    );
  if (!isMatched && !isQuery) return { isActive: false, isQuery: false };
  const isInPlace =
    rule.context == null || isInContext(rule.context, state.ancestors ?? []);
  return { isActive: isMatched && isInPlace, isQuery: isQuery && isInPlace };
}

function activeRules(
  parsed: Parsed,
  state: State,
): {
  active: Array<Rule>;
  queried: Array<Rule>;
  signature: string;
  isDynamic: boolean;
} {
  const active: Array<Rule> = [];
  const queried: Array<Rule> = [];
  let signature = "";
  for (const rule of parsed.rules) {
    const { isActive, isQuery } = matchOf(rule, state);
    signature += isActive ? "1" : "0";
    if (isActive) active.push(rule);
    if (!isQuery) continue;
    signature += "q";
    queried.push(rule);
  }
  let isDynamic = false;
  const applied = new Set([...active, ...queried]);
  for (const rule of applied) {
    if (rule.dynamic !== true) continue;
    isDynamic = true;
    for (const operator of operatorsOf(rule))
      signature += ` ${(INPUTS[operator] ?? INPUTS.pixelRatio)(state)}`;
  }
  return { active, queried, signature, isDynamic };
}

const ruleOperators = new WeakMap<Rule, Set<Operator>>();

function operatorsOf(rule: Rule): Set<Operator> {
  let operators = ruleOperators.get(rule);
  if (operators == null) {
    operators = new Set();
    collectOperators(rule.attrs, operators);
    ruleOperators.set(rule, operators);
  }
  return operators;
}

function collectOperators(value: unknown, operators: Set<Operator>): void {
  if (isExpression(value)) {
    if (RUNTIME_OPERATORS.has(value.op)) operators.add(value.op);
    for (const arg of value.args) collectOperators(arg, operators);
  } else if (Array.isArray(value)) {
    for (const item of value) collectOperators(item, operators);
  } else if (isPlain(value)) {
    for (const item of Object.values(value)) collectOperators(item, operators);
  }
}

export function classSignature(
  tag: string,
  value: string,
  state: State,
): string {
  return activeRules(parse(registry.table, tag, value), state).signature;
}

export function attributesOf(tag: string, value: string): ReadonlySet<string> {
  const parsed = parse(registry.table, tag, value);
  if (parsed.names != null) return parsed.names;
  const names = new Set<string>();
  for (const rule of parsed.rules) {
    if (isQueried(rule)) names.add("boxqueries");
    for (const key of Object.keys(rule.attrs)) {
      const target = key.startsWith("$") ? composed[key] : key;
      if (target != null) names.add(target);
    }
  }
  parsed.names = names;
  return names;
}

export function resolveWith(
  tag: string,
  value: string,
  state: () => State,
): Resolution {
  return resolveClasses(registry.table, tag, value, state);
}
