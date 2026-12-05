import type { Attachment } from "svelte/attachments";
import { createAttachmentKey } from "svelte/attachments";

type Values = Readonly<Record<string, unknown>>;
type Declarations = Array<[string, string]>;
type Edges = {
  top: unknown;
  leading: unknown;
  bottom: unknown;
  trailing: unknown;
};

const appleColors: ReadonlyMap<string, readonly [string, string]> = new Map(
  Object.entries({
    red: ["#ff3b30", "#ff453a"],
    orange: ["#ff9500", "#ff9f0a"],
    yellow: ["#ffcc00", "#ffd60a"],
    green: ["#34c759", "#30d158"],
    mint: ["#00c7be", "#63e6e2"],
    teal: ["#30b0c7", "#40c8e0"],
    cyan: ["#32ade6", "#64d2ff"],
    blue: ["#007aff", "#0a84ff"],
    indigo: ["#5856d6", "#5e5ce6"],
    purple: ["#af52de", "#bf5af2"],
    pink: ["#ff2d55", "#ff375f"],
    brown: ["#a2845e", "#ac8e68"],
    gray: ["#8e8e93", "#8e8e93"],
  }),
);

const systemColors: ReadonlyMap<string, readonly [string, string]> = new Map(
  Object.entries({
    systemBackground: ["#ffffff", "#000000"],
    secondarySystemBackground: ["#f2f2f7", "#1c1c1e"],
    tertiarySystemBackground: ["#ffffff", "#2c2c2e"],
    systemGroupedBackground: ["#f2f2f7", "#000000"],
    secondarySystemGroupedBackground: ["#ffffff", "#1c1c1e"],
    tertiarySystemGroupedBackground: ["#f2f2f7", "#2c2c2e"],
    label: ["#000000", "#ffffff"],
    secondaryLabel: ["rgb(60 60 67 / 0.8)", "rgb(235 235 245 / 0.6)"],
    tertiaryLabel: ["rgb(60 60 67 / 0.3)", "rgb(235 235 245 / 0.3)"],
    quaternaryLabel: ["rgb(60 60 67 / 0.18)", "rgb(235 235 245 / 0.16)"],
    placeholderText: ["rgb(60 60 67 / 0.3)", "rgb(235 235 245 / 0.3)"],
    separator: ["rgb(60 60 67 / 0.29)", "rgb(84 84 88 / 0.65)"],
    opaqueSeparator: ["#c6c6c8", "#38383a"],
    link: ["#007aff", "#0984ff"],
    systemFill: ["rgb(120 120 128 / 0.2)", "rgb(120 120 128 / 0.36)"],
    secondarySystemFill: ["rgb(120 120 128 / 0.16)", "rgb(120 120 128 / 0.32)"],
    tertiarySystemFill: ["rgb(118 118 128 / 0.12)", "rgb(118 118 128 / 0.24)"],
    quaternarySystemFill: [
      "rgb(116 116 128 / 0.08)",
      "rgb(118 118 128 / 0.18)",
    ],
    systemGray: ["#8e8e93", "#8e8e93"],
    systemGray2: ["#aeaeb2", "#636366"],
    systemGray3: ["#c7c7cc", "#48484a"],
    systemGray4: ["#d1d1d6", "#3a3a3c"],
    systemGray5: ["#e5e5ea", "#2c2c2e"],
    systemGray6: ["#f2f2f7", "#1c1c1e"],
  }),
);

const namedColors: ReadonlyMap<string, string> = new Map(
  Object.entries({
    primary: "var(--sn-label)",
    secondary: "var(--sn-secondary-label)",
    accent: "var(--sn-tint)",
    white: "#ffffff",
    black: "#000000",
    clear: "transparent",
    transparent: "transparent",
  }),
);

const hierarchical: ReadonlyMap<string, string> = new Map(
  Object.entries({
    tertiary: "tertiaryLabel",
    quaternary: "quaternaryLabel",
    quinary: "quaternarySystemFill",
  }),
);

const materials: ReadonlyMap<string, number> = new Map(
  Object.entries({
    ultraThinMaterial: 0.35,
    thinMaterial: 0.55,
    regularMaterial: 0.72,
    thickMaterial: 0.85,
    ultraThickMaterial: 0.93,
  }),
);

const textStyles: ReadonlyMap<
  string,
  readonly [size: number, lineHeight: number, weight: number]
> = new Map(
  Object.entries({
    largeTitle: [34, 41, 400],
    title: [28, 34, 400],
    title2: [22, 28, 400],
    title3: [20, 25, 400],
    headline: [17, 22, 600],
    body: [17, 22, 400],
    callout: [16, 21, 400],
    subheadline: [15, 20, 400],
    footnote: [13, 18, 400],
    caption: [12, 16, 400],
    caption2: [11, 13, 400],
  }),
);

const weights: ReadonlyMap<string, number> = new Map(
  Object.entries({
    ultraLight: 100,
    thin: 200,
    light: 300,
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    heavy: 800,
    black: 900,
  }),
);

const designs: ReadonlyMap<string, string> = new Map(
  Object.entries({
    default: "system-ui, -apple-system, sans-serif",
    rounded: "ui-rounded, system-ui, sans-serif",
    serif: "ui-serif, Georgia, serif",
    monospaced: "ui-monospace, Menlo, monospace",
  }),
);

const unitPoints: ReadonlyMap<string, readonly [number, number]> = new Map(
  Object.entries({
    center: [0.5, 0.5],
    top: [0.5, 0],
    bottom: [0.5, 1],
    leading: [0, 0.5],
    trailing: [1, 0.5],
    topLeading: [0, 0],
    topTrailing: [1, 0],
    bottomLeading: [0, 1],
    bottomTrailing: [1, 1],
  }),
);

const blendModes = new Set([
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "soft-light",
  "hard-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "plus-lighter",
  "plus-darker",
]);

const textCases = new Set(["uppercase", "lowercase", "capitalize", "none"]);
const touchActions = new Set(["none", "pan-x", "pan-y"]);

const nativelyDisabled = new Set([
  "button",
  "fieldset",
  "input",
  "optgroup",
  "option",
  "select",
  "textarea",
]);

export const styled: ReadonlySet<string> = new Set([
  "anchorname",
  "aspectratio",
  "background",
  "blendmode",
  "blur",
  "border",
  "boxshadow",
  "boxsizing",
  "clipped",
  "clipshape",
  "color",
  "colorinvert",
  "colorscheme",
  "compositinggroup",
  "contrast",
  "design",
  "disabled",
  "font",
  "grayscale",
  "grow",
  "height",
  "hidden",
  "hittestable",
  "huerotation",
  "italic",
  "linebox",
  "margin",
  "mask",
  "maxheight",
  "maxwidth",
  "minheight",
  "minwidth",
  "offset",
  "opacity",
  "padding",
  "positionanchor",
  "radius",
  "removed",
  "ring",
  "rotation",
  "rotationanchor",
  "saturation",
  "scale",
  "scaleanchor",
  "shadow",
  "shrink",
  "size",
  "textcase",
  "tint",
  "touchaction",
  "weight",
  "width",
  "zindex",
]);

export const passedThrough: ReadonlySet<string> = new Set([
  "aria-checked",
  "aria-description",
  "aria-hidden",
  "aria-label",
  "aria-level",
  "aria-modal",
  "aria-pressed",
  "aria-selected",
  "aria-valuemax",
  "aria-valuemin",
  "aria-valuenow",
  "aria-valuetext",
  "class",
  "dir",
  "draggable",
  "id",
  "lang",
  "onblur",
  "onclick",
  "ondragenter",
  "ondragleave",
  "ondragover",
  "ondragstart",
  "ondrop",
  "onfocus",
  "onintrostart",
  "onkeydown",
  "onoutrostart",
  "onpointercancel",
  "onpointerdown",
  "onpointerenter",
  "onpointerleave",
  "onpointermove",
  "onpointerup",
  "onsubmit",
  "role",
  "slot",
  "style",
  "testid",
]);

const behaviors: ReadonlySet<string> = new Set([
  "focus",
  "focused",
  "focusid",
  "onresize",
  "tag",
]);

export const mapped: ReadonlySet<string> = new Set([
  ...styled,
  "focusable",
  ...behaviors,
]);

export function isLowered(element: string, key: string): boolean {
  return (
    mapped.has(key) && !(key === "disabled" && nativelyDisabled.has(element))
  );
}

function tabindex(value: unknown): string | undefined {
  if (value == null) return undefined;
  return isTrue(value) ? "0" : "-1";
}

function isTrue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return value !== "false";
  return value != null;
}

function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function px(value: number): string {
  return `${String(Math.round(value * 1000) / 1000)}px`;
}

function percent(value: number): string {
  return `${String(Math.round(value * 100_000) / 1000)}%`;
}

function edgesOf(value: unknown): Edges | null {
  if (isRecord(value)) {
    return {
      top: value.top ?? value.vertical,
      leading: value.leading ?? value.horizontal,
      bottom: value.bottom ?? value.vertical,
      trailing: value.trailing ?? value.horizontal,
    };
  }
  if (value == null || Array.isArray(value)) return null;
  return { top: value, leading: value, bottom: value, trailing: value };
}

const sides = [
  ["top", "top"],
  ["leading", "inline-start"],
  ["bottom", "bottom"],
  ["trailing", "inline-end"],
] as const;

function paddingOf(value: unknown): number {
  if (typeof value === "string")
    return numberOf(value) ?? (isTrue(value) ? 16 : 0);
  if (value === true) return 16;
  return numberOf(value) ?? 0;
}

function padding(value: unknown): Declarations {
  const edges = edgesOf(value);
  if (edges == null) return [];
  const result: Declarations = [];
  for (const [edge, side] of sides) {
    const length = paddingOf(edges[edge]);
    if (length >= 0) result.push([`padding-${side}`, px(length)]);
  }
  return result;
}

function margin(value: unknown): Declarations {
  const edges = edgesOf(value);
  if (edges == null) return [];
  const result: Declarations = [];
  for (const [edge, side] of sides) {
    const length = edges[edge];
    const css =
      length === "auto"
        ? "auto"
        : optional(length, "0px", (n) => numeric(n, px));
    if (css == null) return [];
    result.push([`margin-${side}`, css]);
  }
  return result;
}

function lookup<T>(table: ReadonlyMap<string, T>, key: unknown): T | null {
  return typeof key === "string" ? (table.get(key) ?? null) : null;
}

function splitArguments(body: string): Array<string> | null {
  const parts: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (const [index, character] of [...body].entries()) {
    if (character === "(") depth += 1;
    else if (character === ")") depth -= 1;
    else if (character === "," && depth === 0) {
      parts.push(body.slice(start, index));
      start = index + 1;
    }
    if (depth < 0) return null;
  }
  parts.push(body.slice(start));
  return depth === 0 ? parts : null;
}

function lightDark([light, dark]: readonly [string, string]): string {
  return `light-dark(${light}, ${dark})`;
}

export function systemColor(name: string): string | null {
  const pair = systemColors.get(name);
  return pair == null ? null : lightDark(pair);
}

const hex = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const functional =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\w\s.,%/+-]*\)$/;

function lightDarkOf(text: string): string | null {
  const parts = splitArguments(text.slice(11, -1))?.map((part) =>
    colorOf(part),
  );
  if (parts?.length !== 2) return null;
  const [light, dark] = parts;
  return light == null || dark == null ? null : `light-dark(${light}, ${dark})`;
}

export function colorOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const lowercased = text.toLowerCase();
  const named = namedColors.get(lowercased);
  if (named != null) return named;
  const apple = appleColors.get(lowercased);
  if (apple != null) return lightDark(apple);
  const system = systemColors.get(text);
  if (system != null) return lightDark(system);
  if (hex.test(text) || functional.test(lowercased)) return text;
  if (/^[a-z]+$/.test(lowercased)) return lowercased;
  return lowercased.startsWith("light-dark(") && lowercased.endsWith(")")
    ? lightDarkOf(text)
    : null;
}

function styleOf(value: unknown): string | null {
  const level = lookup(hierarchical, value);
  if (level != null) return lightDark(systemColors.get(level) ?? ["", ""]);
  if (typeof value === "string") return colorOf(value);
  return isRecord(value) ? gradientOf(value) : null;
}

function stopsOf(
  value: unknown,
  place: (location: number) => string,
): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const stops: Array<string> = [];
  for (const [index, item] of value.entries()) {
    const fallback = value.length === 1 ? 0 : index / (value.length - 1);
    const color = colorOf(isRecord(item) ? item.color : item);
    if (color == null) return null;
    const location = isRecord(item)
      ? (numberOf(item.location) ?? fallback)
      : fallback;
    stops.push(`${color} ${place(location)}`);
  }
  return stops.join(", ");
}

function pointOf(value: unknown): readonly [number, number] | null {
  return lookup(unitPoints, value);
}

function linearOf(options: Readonly<Record<string, unknown>>): string | null {
  const start = pointOf(options.start ?? "top");
  const end = pointOf(options.end ?? "bottom");
  if (start == null || end == null) return null;
  const [sx, sy] = start;
  const [ex, ey] = end;
  if (sx === ex && sy !== ey) {
    const stops = stopsOf(options.linear, (l) => percent(sy + l * (ey - sy)));
    return stops == null ? null : `linear-gradient(to bottom, ${stops})`;
  }
  if (sy === ey && sx !== ex) {
    const stops = stopsOf(options.linear, (l) => percent(sx + l * (ex - sx)));
    return stops == null ? null : `linear-gradient(to right, ${stops})`;
  }
  if (Math.abs(ex - sx) !== 1 || Math.abs(ey - sy) !== 1) return null;
  const direction = `to ${ey > sy ? "bottom" : "top"} ${ex > sx ? "right" : "left"}`;
  const stops = stopsOf(options.linear, percent);
  return stops == null ? null : `linear-gradient(${direction}, ${stops})`;
}

function gradientOf(options: Readonly<Record<string, unknown>>): string | null {
  if (options.linear != null) return linearOf(options);
  const center = pointOf(options.center ?? "center");
  if (center == null) return null;
  const at = `at ${percent(center[0])} ${percent(center[1])}`;
  if (options.radial != null) {
    const from = numberOf(options.startRadius) ?? 0;
    const to = numberOf(options.endRadius) ?? 100;
    const stops = stopsOf(options.radial, (l) => px(from + l * (to - from)));
    return stops == null
      ? null
      : `radial-gradient(circle ${px(to)} ${at}, ${stops})`;
  }
  if (options.angular != null) {
    const from = numberOf(options.startAngle) ?? 0;
    const to = numberOf(options.endAngle) ?? 360;
    const stops = stopsOf(
      options.angular,
      (l) => `${String(Math.round(l * (to - from) * 1000) / 1000)}deg`,
    );
    return stops == null
      ? null
      : `conic-gradient(from ${String(from + 90)}deg ${at}, ${stops})`;
  }
  return null;
}

function background(value: unknown): Declarations {
  if (typeof value === "string") {
    const alpha = materials.get(value);
    const backdrop: [string, string] = [
      "backdrop-filter",
      "blur(20px) saturate(180%)",
    ];
    if (alpha != null)
      return [
        [
          "background",
          `light-dark(rgb(255 255 255 / ${String(alpha)}), rgb(30 30 30 / ${String(alpha)}))`,
        ],
        backdrop,
      ];
    if (value === "bar") return [["background", "var(--sn-bar)"], backdrop];
  }
  const style = styleOf(value);
  return style == null ? [] : [["background", style]];
}

function frameLength(
  value: unknown,
  property: string,
  bound: "min" | "max" | null,
): Declarations {
  if (value === "infinity") {
    const axis = property === "width" ? "inline-size" : "block-size";
    const filled: Declarations = [
      [axis, "-webkit-fill-available"],
      [axis, "stretch"],
    ];
    return bound === "max" ? [[`max-${property}`, "none"], ...filled] : filled;
  }
  const length = numberOf(value);
  if (length == null) return [];
  return [
    [
      bound == null ? property : `${bound}-${property}`,
      px(Math.max(length, 0)),
    ],
  ];
}

function font(values: Values): Declarations {
  const result: Declarations = [];
  const size = numberOf(values.size);
  const style = lookup(textStyles, values.font);
  if (size != null) result.push(["font-size", px(size)]);
  else if (style != null)
    result.push(
      ["font-size", px(style[0])],
      ["line-height", px(style[1])],
      ["font-weight", String(style[2])],
    );
  const design = lookup(designs, values.design);
  if (design != null) result.push(["font-family", design]);
  const weight = lookup(weights, values.weight);
  if (weight != null) result.push(["font-weight", String(weight)]);
  if (values.italic != null)
    result.push(["font-style", isTrue(values.italic) ? "italic" : "normal"]);
  return result;
}

function border(value: unknown): Declarations {
  if (typeof value === "string") {
    const color = colorOf(value);
    return color == null ? [] : [["border", `1px solid ${color}`]];
  }
  if (!isRecord(value)) return [];
  const color = optional(value.color, "var(--sn-separator)", styleOf);
  if (color == null) return [];
  const result: Declarations = [
    ["border-style", "solid"],
    ["border-color", color],
  ];
  if (isRecord(value.width)) {
    for (const [edge, side] of sides)
      result.push([
        `border-${side}-width`,
        px(Math.max(numberOf(value.width[edge]) ?? 0, 0)),
      ]);
  } else {
    result.push(["border-width", px(Math.max(numberOf(value.width) ?? 1, 0))]);
  }
  return result;
}

function ring(value: unknown): Declarations {
  if (!isRecord(value)) return [];
  const width = numberOf(value.width);
  if (width == null || width <= 0) return [];
  const color = optional(value.color, "currentColor", styleOf);
  if (color == null) return [];
  return [
    ["outline", `${px(width)} solid ${color}`],
    ["outline-offset", "0px"],
  ];
}

function shadow(value: unknown): string | null {
  const fallback = "rgb(0 0 0 / 0.33)";
  const radius = numberOf(value);
  if (radius != null)
    return `drop-shadow(0px 0px ${px(Math.max(radius, 0))} ${fallback})`;
  if (!isRecord(value)) return null;
  const color = optional(value.color, fallback, colorOf);
  if (color == null) return null;
  const blur = Math.max(numberOf(value.radius) ?? 4, 0);
  return `drop-shadow(${px(numberOf(value.x) ?? 0)} ${px(numberOf(value.y) ?? 0)} ${px(blur)} ${color})`;
}

function boxShadow(value: unknown): string | null {
  const layers = Array.isArray(value) ? value : [value];
  const result: Array<string> = [];
  for (const layer of layers) {
    if (!isRecord(layer)) continue;
    const color = optional(layer.color, "", colorOf);
    if (color == null) return null;
    const parts = [
      isTrue(layer.inset ?? false) ? "inset" : "",
      px(numberOf(layer.x) ?? 0),
      px(numberOf(layer.y) ?? 0),
      px(Math.max(numberOf(layer.blur) ?? 0, 0)),
      px(numberOf(layer.spread) ?? 0),
      color,
    ];
    result.push(parts.filter((part) => part !== "").join(" "));
  }
  return result.length === 0 ? null : result.join(", ");
}

const shapes = new Set(["circle", "ellipse"]);
const sizes = new Set([
  "closest-corner",
  "closest-side",
  "farthest-corner",
  "farthest-side",
]);

function maskStopsOf(items: unknown): string | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const parts: Array<string> = [];
  for (const [index, stop] of items.entries()) {
    const color = isRecord(stop) ? colorOf(stop.color) : null;
    if (color == null || !isRecord(stop)) return null;
    const location = numberOf(stop.location);
    const offset = numberOf(stop.offset);
    const fallback = items.length === 1 ? 0 : index / (items.length - 1);
    const at = offset == null ? percent(fallback) : px(offset);
    parts.push(`${color} ${location == null ? at : percent(location)}`);
  }
  return parts.join(", ");
}

function maskLayerOf(layer: Readonly<Record<string, unknown>>): string | null {
  if (layer.linear != null) {
    const list = maskStopsOf(layer.linear);
    return list == null
      ? null
      : `linear-gradient(${String(numberOf(layer.angle) ?? 180)}deg, ${list})`;
  }
  const list = maskStopsOf(layer.radial);
  if (list == null) return null;
  const shape = optional(layer.shape, "ellipse", (value) =>
    memberOf(value, shapes),
  );
  const size = optional(layer.size, "farthest-corner", (value) =>
    memberOf(value, sizes),
  );
  if (shape == null || size == null) return null;
  const center: Array<unknown> = Array.isArray(layer.center)
    ? layer.center
    : [];
  const x = numberOf(center[0]) ?? 0.5;
  const y = numberOf(center[1]) ?? 0.5;
  return `radial-gradient(${shape} ${size} at ${percent(x)} ${percent(y)}, ${list})`;
}

function maskOf(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const layers: Array<string> = [];
  for (const layer of value) {
    const css = isRecord(layer) ? maskLayerOf(layer) : null;
    if (css == null) return null;
    layers.push(css);
  }
  return layers.length === 0 ? null : layers.join(", ");
}

function clipShape(value: unknown): Declarations {
  switch (value) {
    case "rectangle": {
      return [["contain", "paint"]];
    }
    case "circle": {
      return [["clip-path", "circle(closest-side)"]];
    }
    case "capsule": {
      return [
        ["border-radius", "9999px"],
        ["contain", "paint"],
      ];
    }
    case "ellipse": {
      return [
        ["border-radius", "50%"],
        ["contain", "paint"],
      ];
    }
  }
  const radius = numberOf(value);
  if (radius != null)
    return [
      ["border-radius", px(Math.max(radius, 0))],
      ["contain", "paint"],
    ];
  if (!isRecord(value) || value.d != null) return [];
  const corner = (name: string): string =>
    px(Math.max(numberOf(value[name]) ?? 0, 0));
  return [
    [
      "border-radius",
      `${corner("topLeading")} ${corner("topTrailing")} ${corner("bottomTrailing")} ${corner("bottomLeading")}`,
    ],
    ["contain", "paint"],
  ];
}

function around(anchor: unknown, inner: string): string {
  const [x, y] = pointOf(anchor ?? "center") ?? [0.5, 0.5];
  return `translate(${percent(x)}, ${percent(y)}) ${inner} translate(${percent(-x)}, ${percent(-y)})`;
}

function transforms(values: Values): Declarations {
  const list: Array<string> = [];
  const factor = values.scale;
  const scaleX = numberOf(isRecord(factor) ? factor.x : factor);
  const scaleY = numberOf(isRecord(factor) ? factor.y : factor);
  if (scaleX != null || scaleY != null)
    list.push(
      around(
        values.scaleanchor,
        `scale(${String(scaleX ?? 1)}, ${String(scaleY ?? 1)})`,
      ),
    );
  const degrees = numberOf(values.rotation);
  if (degrees != null)
    list.push(around(values.rotationanchor, `rotate(${String(degrees)}deg)`));
  const offset = values.offset;
  if (isRecord(offset) && (offset.x != null || offset.y != null)) {
    const x = optional(offset.x, "0px", (n) => numeric(n, px));
    const y = optional(offset.y, "0px", (n) => numeric(n, px));
    if (x != null && y != null) list.push(`translate(${x}, ${y})`);
  }
  if (list.length === 0) return [];
  return [
    ["transform-origin", "0 0"],
    ["transform", list.join(" ")],
  ];
}

export function isSet(value: unknown): boolean {
  return value != null && isTrue(value);
}

function optional(
  value: unknown,
  fallback: string,
  parse: (value: unknown) => string | null,
): string | null {
  return value == null ? fallback : parse(value);
}

function memberOf(value: unknown, allowed: ReadonlySet<string>): string | null {
  return typeof value === "string" && allowed.has(value) ? value : null;
}

function declared(property: string, value: string | null): Declarations {
  return value == null ? [] : [[property, value]];
}

function numeric(
  value: unknown,
  format: (number: number) => string,
): string | null {
  const number = numberOf(value);
  return number == null ? null : format(number);
}

function filters(values: Values): string | null {
  const grayscale =
    numberOf(values.grayscale) ?? (isSet(values.grayscale) ? 1 : null);
  const blur = numberOf(values.blur);
  const result = [
    values.shadow === false ? null : shadow(values.shadow),
    blur != null && blur > 0 ? `blur(${px(blur)})` : null,
    grayscale == null ? null : `grayscale(${String(grayscale)})`,
    numeric(values.saturation, (n) => `saturate(${String(n)})`),
    numeric(values.contrast, (n) => `contrast(${String(n)})`),
    numeric(values.huerotation, (n) => `hue-rotate(${String(n)}deg)`),
    isSet(values.colorinvert) ? "invert(1)" : null,
  ].filter((part) => part != null);
  return result.length === 0 ? null : result.join(" ");
}

function anchorName(value: unknown): string | null {
  if (typeof value !== "string" || !/^[\w-]+$/.test(value)) return null;
  return value.startsWith("--") ? value : `--${value}`;
}

const schemes = new Set(["light", "dark"]);
const boxSizings = new Set(["content-box", "border-box"]);

function layout(values: Values): Declarations {
  const scheme = memberOf(values.colorscheme, schemes);
  const ratio = numberOf(values.aspectratio);
  return [
    ...(scheme == null
      ? []
      : ([
          ["color-scheme", scheme],
          ["color", "var(--sn-label)"],
          ["accent-color", "var(--sn-tint)"],
        ] satisfies Declarations)),
    ...declared("box-sizing", memberOf(values.boxsizing, boxSizings)),
    ...frameLength(values.width, "width", null),
    ...frameLength(values.height, "height", null),
    ...frameLength(values.minwidth, "width", "min"),
    ...frameLength(values.maxwidth, "width", "max"),
    ...frameLength(values.minheight, "height", "min"),
    ...frameLength(values.maxheight, "height", "max"),
    ...declared(
      "aspect-ratio",
      ratio != null && ratio > 0 ? String(ratio) : null,
    ),
    ...declared(
      "line-height",
      numeric(values.linebox, (n) => px(Math.max(n, 0))),
    ),
    ...declared(
      "flex-grow",
      values.grow == null ? null : String(Number(isTrue(values.grow))),
    ),
    ...declared(
      "flex-shrink",
      values.shrink == null ? null : String(Number(isTrue(values.shrink))),
    ),
    ...padding(values.padding),
    ...margin(values.margin),
    ...border(values.border),
  ];
}

function typography(values: Values): Declarations {
  const tint = colorOf(values.tint);
  return [
    ...font(values),
    ...declared("color", values.color == null ? null : styleOf(values.color)),
    ...(tint == null
      ? []
      : ([
          ["accent-color", tint],
          ["--sn-tint", tint],
        ] satisfies Declarations)),
    ...declared("text-transform", memberOf(values.textcase, textCases)),
  ];
}

const imageFits: ReadonlyMap<string, string> = new Map([
  ["fit", "contain"],
  ["fill", "cover"],
  ["stretch", "fill"],
]);

function cssString(text: string): string {
  let escaped = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    escaped +=
      character === '"' || character === "\\" || code === 0x7f || code < 0x20
        ? `\\${code.toString(16)} `
        : character;
  }
  return `"${escaped}"`;
}

function imageFit(value: unknown): Declarations {
  if (!isRecord(value)) return [];
  const { fit, src } = value;
  if (fit !== "tile") return declared("object-fit", lookup(imageFits, fit));
  if (typeof src !== "string" || src.trim() === "") return [];
  return [
    ["object-fit", "none"],
    ["object-position", "0 0"],
    ["background-image", `url(${cssString(src)})`],
    ["background-repeat", "repeat"],
    ["background-position", "0 0"],
    ["background-origin", "content-box"],
  ];
}

function appearance(values: Values): Declarations {
  const radius = numberOf(values.radius);
  const mask = maskOf(values.mask);
  return [
    ...background(values.background),
    ...imageFit(values.fit),
    ...(radius == null
      ? []
      : ([
          ["border-radius", px(Math.max(radius, 0))],
          ["contain", "paint"],
        ] satisfies Declarations)),
    ...clipShape(values.clipshape),
    ...declared("contain", isSet(values.clipped) ? "paint" : null),
    ...declared(
      "box-shadow",
      values.boxshadow === false ? null : boxShadow(values.boxshadow),
    ),
    ...(mask == null
      ? []
      : ([
          ["mask-image", mask],
          ["mask-composite", "intersect"],
        ] satisfies Declarations)),
    ...ring(values.ring),
    ...transforms(values),
    ...declared("filter", filters(values)),
    ...declared("opacity", numeric(values.opacity, String)),
    ...declared("mix-blend-mode", memberOf(values.blendmode, blendModes)),
    ...declared("isolation", isSet(values.compositinggroup) ? "isolate" : null),
  ];
}

function availability(values: Values): Declarations {
  const zIndex = numberOf(values.zindex);
  return [
    ...(zIndex == null
      ? []
      : ([
          ["position", "relative"],
          ["z-index", String(Math.trunc(zIndex))],
        ] satisfies Declarations)),
    ...declared("anchor-name", anchorName(values.anchorname)),
    ...declared("position-anchor", anchorName(values.positionanchor)),
    ...declared(
      "pointer-events",
      (values.hittestable != null && !isTrue(values.hittestable)) ||
        isSet(values.disabled)
        ? "none"
        : null,
    ),
    ...declared("touch-action", memberOf(values.touchaction, touchActions)),
    ...declared("visibility", isSet(values.hidden) ? "hidden" : null),
    ...declared("display", isSet(values.removed) ? "none" : null),
  ];
}

function declarationsOf(values: Values): Declarations {
  return [
    ...layout(values),
    ...typography(values),
    ...appearance(values),
    ...availability(values),
  ];
}

export function cssOf(values: Values): string {
  return declarationsOf(values)
    .map(([property, value]) => `${property}: ${value}`)
    .join("; ");
}

function style(base: unknown, values: Values): string | undefined {
  const css = cssOf(values);
  const own = typeof base === "string" ? base.trim() : "";
  if (css === "") return own === "" ? undefined : own;
  return own === "" ? css : `${own}; ${css}`;
}

function points(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? px(Math.max(value, 0))
    : null;
}

function iconPaint(value: string): string {
  if (value === "none") return value;
  return hex.test(value) ? value : "currentColor";
}

function strokeWidth(value: unknown): number | undefined {
  const width = numberOf(value);
  return width == null || width < 0 ? undefined : width;
}

function columnWidth(value: unknown): string | undefined {
  const bounds = isRecord(value)
    ? value
    : { min: value, ideal: value, max: value };
  const declarations: Declarations = [
    ...declared("min-inline-size", points(bounds.min)),
    ...declared("inline-size", points(bounds.ideal) ?? points(bounds.max)),
    ...declared("max-inline-size", points(bounds.max)),
  ];
  if (declarations.length === 0) return undefined;
  return declarations
    .map(([property, length]) => `${property}: ${length}`)
    .join("; ");
}

export type Detent = { css: string; pixels: (viewport: number) => number };

const sheetGap = 48;

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function fractionDetent(fraction: number): Detent {
  const rounded = Math.round(fraction * 10_000) / 10_000;
  return {
    css: `calc((100dvh - ${px(sheetGap)}) * ${String(rounded)})`,
    pixels: (viewport) => Math.max(viewport - sheetGap, 0) * rounded,
  };
}

function detent(value: unknown): Detent | null {
  if (value === "medium") return fractionDetent(0.5);
  if (value === "large") return fractionDetent(1);
  if (!isRecord(value)) return null;
  const { fraction, points: height } = value;
  if (isPositive(fraction) && fraction <= 1) return fractionDetent(fraction);
  if (!isPositive(height)) return null;
  return {
    css: `min(${px(height)}, 100dvh - ${px(sheetGap)})`,
    pixels: (viewport) => Math.min(height, Math.max(viewport - sheetGap, 0)),
  };
}

function detents(value: unknown): Array<Detent> {
  const items: Array<unknown> = Array.isArray(value) ? value : [];
  const found: Array<Detent> = [];
  for (const item of items) {
    const parsed = detent(item);
    if (parsed != null && found.every((other) => other.css !== parsed.css))
      found.push(parsed);
  }
  return found.length === 0 ? [fractionDetent(1)] : found;
}

function presentationBackground(value: unknown): string | undefined {
  const css = cssOf({
    background: isRecord(value)
      ? value.glass === "clear"
        ? "ultraThinMaterial"
        : "regularMaterial"
      : value,
  });
  return css === "" ? undefined : css;
}

function ownStyle(props: unknown, fallback: unknown): unknown {
  return isRecord(props) && Object.hasOwn(props, "style")
    ? props.style
    : fallback;
}

type Control =
  | HTMLButtonElement
  | HTMLInputElement
  | HTMLSelectElement
  | HTMLTextAreaElement;

type Hold = {
  count: number;
  disabled: boolean;
  tabindex: string | null;
  label: string | null | undefined;
};

const interactive =
  'a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable]:not([contenteditable="false"])';
const watched = [
  "disabled",
  "tabindex",
  "aria-disabled",
  "href",
  "controls",
  "contenteditable",
];
const holds = new WeakMap<Element, Hold>();

function isControl(element: Element): element is Control {
  return (
    element instanceof HTMLButtonElement ||
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  );
}

function restore(element: Element, name: string, value: string | null): void {
  if (value == null) {
    element.removeAttribute(name);
    return;
  }
  element.setAttribute(name, value);
}

function enforce(element: Element, hold: Hold): void {
  if (isControl(element)) {
    if (!element.disabled) element.disabled = true;
    return;
  }
  if (element.getAttribute("tabindex") !== "-1")
    element.setAttribute("tabindex", "-1");
  if (
    hold.label !== undefined &&
    element.getAttribute("aria-disabled") !== "true"
  )
    element.setAttribute("aria-disabled", "true");
}

function hold(element: Element, root: Element): void {
  const existing = holds.get(element);
  if (existing != null) {
    existing.count += 1;
    return;
  }
  const isPlain = !isControl(element) && element !== root;
  const entry: Hold = {
    count: 1,
    disabled: isControl(element) && element.disabled,
    tabindex: element.getAttribute("tabindex"),
    label: isPlain ? element.getAttribute("aria-disabled") : undefined,
  };
  holds.set(element, entry);
  enforce(element, entry);
}

function release(element: Element): void {
  const entry = holds.get(element);
  if (entry == null) return;
  entry.count -= 1;
  if (entry.count > 0) return;
  holds.delete(element);
  if (isControl(element)) {
    element.disabled = entry.disabled;
    return;
  }
  restore(element, "tabindex", entry.tabindex);
  if (entry.label !== undefined) restore(element, "aria-disabled", entry.label);
}

function changed(element: Element, name: string | null, entry: Hold): void {
  const value = name == null ? null : element.getAttribute(name);
  if (isControl(element)) {
    if (name === "disabled" && !element.disabled) entry.disabled = false;
  } else if (name === "tabindex" && value !== "-1") {
    entry.tabindex = value;
  } else if (name === "aria-disabled" && value !== "true") {
    entry.label = entry.label === undefined ? undefined : value;
  }
  enforce(element, entry);
}

function isExempt(root: Element, node: Node): boolean {
  if (!(root instanceof HTMLFieldSetElement)) return false;
  return root.querySelector(":scope > legend")?.contains(node) === true;
}

function block(event: Event): void {
  const { currentTarget, target } = event;
  if (
    currentTarget instanceof Element &&
    target instanceof Node &&
    isExempt(currentTarget, target)
  )
    return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

class Disabling {
  readonly #root: Element;
  readonly #owned = new Set<Element>();

  constructor(root: Element) {
    this.#root = root;
  }

  #attribute({ target, attributeName }: MutationRecord): void {
    if (!(target instanceof Element)) return;
    const entry = holds.get(target);
    if (entry != null && this.#owned.has(target))
      changed(target, attributeName, entry);
    else this.take(target);
  }

  #prune(): void {
    for (const element of this.#owned) {
      if (this.#root.contains(element)) continue;
      this.#owned.delete(element);
      release(element);
    }
  }

  take(node: Node): void {
    if (!(node instanceof Element)) return;
    const found = [...node.querySelectorAll(interactive)];
    if (node.matches(interactive)) found.unshift(node);
    for (const element of found) {
      if (this.#owned.has(element) || isExempt(this.#root, element)) continue;
      this.#owned.add(element);
      hold(element, this.#root);
    }
  }

  update(records: Array<MutationRecord>): void {
    for (const record of records) {
      if (record.type === "attributes") this.#attribute(record);
      for (const node of record.addedNodes) this.take(node);
    }
    if (records.some(({ removedNodes }) => removedNodes.length > 0))
      this.#prune();
  }

  releaseAll(): void {
    for (const element of this.#owned) release(element);
    this.#owned.clear();
  }
}

function disable(root: Element): () => void {
  const disabling = new Disabling(root);
  disabling.take(root);
  const { activeElement } = document;
  if (
    activeElement instanceof HTMLElement &&
    root.contains(activeElement) &&
    !isExempt(root, activeElement)
  )
    activeElement.blur();
  const observer = new MutationObserver((records) => {
    disabling.update(records);
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: watched,
  });
  root.addEventListener("click", block, { capture: true });
  return () => {
    observer.disconnect();
    root.removeEventListener("click", block, { capture: true });
    disabling.releaseAll();
  };
}

const attachment = createAttachmentKey();

function disabled(
  value: unknown,
): { "aria-disabled"?: "true" } & Record<symbol, Attachment | false> {
  return isSet(value)
    ? { "aria-disabled": "true", [attachment]: disable }
    : { [attachment]: false };
}

function disabledWithin(value: unknown): Attachment | false {
  return isSet(value) && disable;
}

export const buttonRoles: ReadonlySet<string> = new Set([
  "destructive",
  "cancel",
  "confirm",
  "close",
]);

function ariaRole(value: unknown): string | undefined {
  return typeof value === "string" && !buttonRoles.has(value)
    ? value
    : undefined;
}

function isAttachment(value: unknown): value is Attachment {
  return typeof value === "function";
}

function forwarded(
  props: object,
): Record<string, unknown> & Record<symbol, Attachment> {
  const result: Record<string, unknown> & Record<symbol, Attachment> = {};
  for (const key of Reflect.ownKeys(props)) {
    const value: unknown = Reflect.get(props, key);
    if (typeof key === "symbol") {
      if (isAttachment(value)) result[key] = value;
    } else if (
      passedThrough.has(key) ||
      (typeof value === "function" && key.startsWith("on"))
    )
      result[key] = value;
  }
  return result;
}

export default {
  style,
  ariaRole,
  forwarded,
  ownStyle,
  tabindex,
  disabled,
  disabledWithin,
  columnWidth,
  points,
  detent,
  detents,
  presentationBackground,
  iconPaint,
  strokeWidth,
};
