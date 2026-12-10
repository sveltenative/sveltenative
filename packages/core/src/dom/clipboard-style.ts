type Property = {
  name: string;
  value: string;
  isImportant: boolean;
  isImplicit: boolean;
};

const WIDE = new Set(["initial", "inherit", "unset", "revert", "revert-layer"]);

const SIDES = ["top", "right", "bottom", "left"];

const BORDER_STYLES = new Set([
  "none",
  "hidden",
  "dotted",
  "dashed",
  "solid",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
]);

const LINE_KEYWORDS = new Set([
  "none",
  "underline",
  "overline",
  "line-through",
  "blink",
  "spelling-error",
  "grammar-error",
]);

const DECORATION_STYLES = new Set([
  "solid",
  "double",
  "dotted",
  "dashed",
  "wavy",
]);

const REPEATS = new Set([
  "repeat",
  "repeat-x",
  "repeat-y",
  "no-repeat",
  "space",
  "round",
]);

const ATTACHMENTS = new Set(["scroll", "fixed", "local"]);

const WHITE_SPACE: Record<string, [string, string]> = {
  normal: ["collapse", "wrap"],
  pre: ["preserve", "nowrap"],
  nowrap: ["collapse", "nowrap"],
  "pre-wrap": ["preserve", "wrap"],
  "pre-line": ["preserve-breaks", "wrap"],
  "break-spaces": ["break-spaces", "wrap"],
};

const ALIASES: Record<string, string> = {
  "-webkit-user-select": "user-select",
  "word-wrap": "overflow-wrap",
  "-webkit-appearance": "appearance",
  "grid-gap": "gap",
  "grid-row-gap": "row-gap",
  "grid-column-gap": "column-gap",
};

const UNITLESS = new Set([
  "line-height",
  "font-weight",
  "opacity",
  "z-index",
  "orphans",
  "widows",
  "flex-grow",
  "flex-shrink",
  "order",
  "tab-size",
  "column-count",
  "fill-opacity",
  "stroke-opacity",
  "stop-opacity",
  "flood-opacity",
  "stroke-miterlimit",
  "-webkit-line-clamp",
  "zoom",
  "aspect-ratio",
  "scale",
  "rotate",
  "transform",
]);

const NAMED_COLOR = /^[a-z]+$/;

const CASED =
  /font-family|animation|grid|counter|content|transition|container-name|anchor|view-transition/;

function isBreak(character: string, separator: string): boolean {
  return character === separator || (separator === " " && /\s/.test(character));
}

function nest(
  state: { depth: number; quote: string },
  character: string,
): void {
  if (state.quote !== "") {
    if (character === state.quote) state.quote = "";
    return;
  }
  switch (character) {
    case '"':
    case "'": {
      state.quote = character;
      break;
    }
    case "(": {
      state.depth += 1;
      break;
    }
    case ")": {
      state.depth = Math.max(0, state.depth - 1);
      break;
    }
    default:
  }
}

function words(value: string, separator = " "): Array<string> {
  const parts: Array<string> = [];
  const state = { depth: 0, quote: "" };
  let current = "";
  for (const character of value) {
    if (
      state.quote === "" &&
      state.depth === 0 &&
      isBreak(character, separator)
    ) {
      if (current !== "") parts.push(current);
      current = "";
      continue;
    }
    current += character;
    nest(state, character);
  }
  if (current !== "") parts.push(current);
  return parts;
}

function leading(text: string): number {
  return Number(
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(text.trim())?.[0] ??
      NaN,
  );
}

function number(text: string): string {
  const value = Number(text);
  if (!Number.isFinite(value)) return text;
  return String(Number(value.toPrecision(6)));
}

function channel(text: string): number {
  const value = text.trimEnd().endsWith("%")
    ? (leading(text) / 100) * 255
    : leading(text);
  return Math.round(Math.min(255, Math.max(0, value)));
}

function alpha(text: string | undefined): number {
  if (text == null) return 1;
  const value = text.trimEnd().endsWith("%")
    ? leading(text) / 100
    : leading(text);
  return Math.min(1, Math.max(0, value));
}

function rgb(
  red: number,
  green: number,
  blue: number,
  opacity: number,
): string {
  if (opacity >= 1) return `rgb(${red}, ${green}, ${blue})`;
  const byte = Math.round(opacity * 255);
  const short = Math.round(opacity * 100) / 100;
  const shown =
    Math.round(short * 255) === byte
      ? short
      : Math.round(opacity * 1000) / 1000;
  return `rgba(${red}, ${green}, ${blue}, ${shown})`;
}

function hue(text: string): number {
  const value = leading(text);
  if (text.endsWith("turn")) return value * 360;
  if (text.endsWith("rad")) return (value * 180) / Math.PI;
  if (text.endsWith("grad")) return value * 0.9;
  return value;
}

function hsl(parts: Array<string>): [number, number, number] {
  const h = (((hue(parts[0] ?? "0") % 360) + 360) % 360) / 360;
  const s = Math.min(1, Math.max(0, leading(parts[1] ?? "0") / 100));
  const l = Math.min(1, Math.max(0, leading(parts[2] ?? "0") / 100));
  const convert = (offset: number): number => {
    const k = (offset + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return [convert(0), convert(8), convert(4)];
}

function color(token: string): string | null {
  const lower = token.toLowerCase();
  const hex = /^#([\da-f]{3,8})$/.exec(lower);
  if (hex != null) {
    const digits = hex[1] ?? "";
    if (![3, 4, 6, 8].includes(digits.length)) return null;
    const full =
      digits.length <= 4
        ? [...digits].map((digit) => digit + digit).join("")
        : digits;
    const read = (at: number): number =>
      Number.parseInt(full.slice(at, at + 2), 16);
    return rgb(
      read(0),
      read(2),
      read(4),
      full.length === 8 ? read(6) / 255 : 1,
    );
  }
  const call = /^(rgba?|hsla?)\((.*)\)$/.exec(lower);
  if (call == null) return null;
  const body = call[2] ?? "";
  const [main = "", slash] = body.split("/", 2);
  const parts = main.includes(",")
    ? main.split(",").map((part) => part.trim())
    : words(main);
  const opacity = alpha(slash ?? parts[3]);
  if (call[1]?.startsWith("rgb") === true)
    return rgb(
      channel(parts[0] ?? "0"),
      channel(parts[1] ?? "0"),
      channel(parts[2] ?? "0"),
      opacity,
    );
  const [red, green, blue] = hsl(parts);
  return rgb(red, green, blue, opacity);
}

function token(name: string, value: string): string {
  const lower = value.toLowerCase();
  if (WIDE.has(lower)) return lower;
  const converted = color(value);
  if (converted != null) return converted;
  const numeric =
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(value);
  if (numeric != null) {
    const amount = number(numeric[1] ?? "0");
    const unit = (numeric[2] ?? "").toLowerCase();
    if (unit === "" && amount === "0" && !UNITLESS.has(name)) return "0px";
    return `${amount}${unit}`;
  }
  if (lower === "currentcolor") return "currentcolor";
  if (!CASED.test(name) && /^-?[a-z][a-z-]*$/.test(lower)) return lower;
  return value;
}

function canonical(name: string, value: string): string {
  if (name.startsWith("--")) return value.trim();
  const separator = name === "font-family" ? "," : " ";
  const parts = words(value.trim(), separator).map((part) =>
    token(name, part.trim()),
  );
  return parts.join(separator === "," ? ", " : " ");
}

function implicitAll(names: Array<string>): Array<[string, string, boolean]> {
  return names.map((name) => [name, "initial", true]);
}

function boxSides(prefix: string, suffix: string): Array<string> {
  return SIDES.map((side) => `${prefix}${side}${suffix}`);
}

const BOXES: Record<string, Array<string>> = {
  margin: boxSides("margin-", ""),
  padding: boxSides("padding-", ""),
  inset: boxSides("", ""),
  "border-width": boxSides("border-", "-width"),
  "border-style": boxSides("border-", "-style"),
  "border-color": boxSides("border-", "-color"),
  "scroll-margin": boxSides("scroll-margin-", ""),
  "scroll-padding": boxSides("scroll-padding-", ""),
};

const PAIRS: Record<string, Array<string>> = {
  gap: ["row-gap", "column-gap"],
  overflow: ["overflow-x", "overflow-y"],
};

const BORDER_IMAGE = [
  "border-image-source",
  "border-image-slice",
  "border-image-width",
  "border-image-outset",
  "border-image-repeat",
];

const DECORATION = [
  "text-decoration-line",
  "text-decoration-thickness",
  "text-decoration-style",
  "text-decoration-color",
];

const BACKGROUND = [
  "background-image",
  "background-position-x",
  "background-position-y",
  "background-size",
  "background-repeat",
  "background-attachment",
  "background-origin",
  "background-clip",
  "background-color",
];

function sideLonghands(side: string): Array<string> {
  return [
    `border-${side}-width`,
    `border-${side}-style`,
    `border-${side}-color`,
  ];
}

const SHORTHANDS: Record<string, Array<string>> = {
  ...BOXES,
  ...PAIRS,
  "white-space": ["white-space-collapse", "text-wrap-mode"],
  "text-decoration": DECORATION,
  background: BACKGROUND,
  "border-top": sideLonghands("top"),
  "border-right": sideLonghands("right"),
  "border-bottom": sideLonghands("bottom"),
  "border-left": sideLonghands("left"),
  border: [...SIDES.flatMap((side) => sideLonghands(side)), ...BORDER_IMAGE],
};

const OWNERS = new Map<string, Array<string>>();
for (const [shorthand, longhands] of Object.entries(SHORTHANDS))
  for (const longhand of longhands)
    OWNERS.set(longhand, [...(OWNERS.get(longhand) ?? []), shorthand]);
for (const owners of OWNERS.values())
  owners.sort(
    (a, b) => (SHORTHANDS[b]?.length ?? 0) - (SHORTHANDS[a]?.length ?? 0),
  );

function border(parts: Array<string>): [string, string, string] | null {
  let width: string | null = null;
  let style: string | null = null;
  let tint: string | null = null;
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (style == null && BORDER_STYLES.has(lower)) style = lower;
    else if (
      width == null &&
      (/^[\d.+-]/.test(part) || ["thin", "medium", "thick"].includes(lower))
    )
      width = token("border-top-width", part);
    else if (tint == null) tint = token("border-top-color", part);
    else return null;
  }
  return [width ?? "", style ?? "", tint ?? ""];
}

function expandBorder(
  names: Array<Array<string>>,
  parts: Array<string>,
): Array<[string, string, boolean]> | null {
  const found = border(parts);
  if (found == null) return null;
  const out: Array<[string, string, boolean]> = [];
  for (const side of names)
    for (const [index, name] of side.entries()) {
      const value = found[index] ?? "";
      out.push([name, value === "" ? "initial" : value, value === ""]);
    }
  return out;
}

function expandDecoration(
  parts: Array<string>,
): Array<[string, string, boolean]> | null {
  const lines: Array<string> = [];
  let thickness: string | null = null;
  let style: string | null = null;
  let tint: string | null = null;
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (LINE_KEYWORDS.has(lower)) lines.push(lower);
    else if (style == null && DECORATION_STYLES.has(lower)) style = lower;
    else if (
      thickness == null &&
      (lower === "auto" || lower === "from-font" || /^[\d.+-]/.test(part))
    )
      thickness = token("text-decoration-thickness", part);
    else if (tint == null) tint = token("text-decoration-color", part);
    else return null;
  }
  const values = [lines.join(" "), thickness ?? "", style ?? "", tint ?? ""];
  return DECORATION.map((name, index) => {
    const value = values[index] ?? "";
    return [name, value === "" ? "initial" : value, value === ""];
  });
}

function expandBackground(
  parts: Array<string>,
): Array<[string, string, boolean]> | null {
  const found = new Map<string, string>();
  for (const part of parts) {
    const lower = part.toLowerCase();
    const key =
      lower === "none" || /^(?:url|[a-z-]*gradient|image-set)\(/.test(lower)
        ? "background-image"
        : REPEATS.has(lower)
          ? "background-repeat"
          : ATTACHMENTS.has(lower)
            ? "background-attachment"
            : "background-color";
    if (found.has(key)) return null;
    const value = token(key, part);
    if (
      key === "background-color" &&
      color(part) == null &&
      !NAMED_COLOR.test(lower)
    )
      return null;
    found.set(key, value);
  }
  return BACKGROUND.map((name) => {
    const value = found.get(name);
    return [name, value ?? "initial", value == null];
  });
}

function expandSides(
  name: string,
  parts: Array<string>,
): Array<[string, string, boolean]> | null | undefined {
  const box = BOXES[name];
  if (box != null) {
    if (parts.length === 0 || parts.length > 4) return null;
    const [top = "", right = top, bottom = top, left = right] = parts;
    return box.map((longhand, index) => [
      longhand,
      token(longhand, [top, right, bottom, left][index] ?? ""),
      false,
    ]);
  }
  const pair = PAIRS[name];
  if (pair == null) return undefined;
  if (parts.length === 0 || parts.length > 2) return null;
  const [first = "", second = first] = parts;
  return [
    [pair[0] ?? "", token(pair[0] ?? "", first), false],
    [pair[1] ?? "", token(pair[1] ?? "", second), false],
  ];
}

function wideValue(found: Array<Property>): string | null {
  const wide = found.filter(
    (property) => !property.isImplicit && WIDE.has(property.value),
  );
  if (wide.length === 0) return null;
  const [first] = wide;
  return wide.length === found.length &&
    wide.every((property) => property.value === first?.value)
    ? (first?.value ?? "")
    : "";
}

function boxValue(values: Array<string>): string {
  const [top, right, bottom, left] = values;
  let count = 1;
  if (right !== left) count = 4;
  else if (top !== bottom) count = 3;
  else if (top !== right) count = 2;
  return values.slice(0, count).join(" ");
}

function whitespaceValue(values: Array<string>): string {
  for (const [keyword, [collapse, wrap]] of Object.entries(WHITE_SPACE))
    if (values[0] === collapse && values[1] === wrap) return keyword;
  return "";
}

function joined(found: Array<Property>): string {
  const parts = found
    .filter((property) => !property.isImplicit)
    .map((property) => property.value);
  return parts.length === 0 ? "none" : parts.join(" ");
}

function expand(
  name: string,
  raw: string,
): Array<[string, string, boolean]> | null {
  const value = raw.trim();
  const lower = value.toLowerCase();
  const longhands = SHORTHANDS[name];
  if (longhands == null) return null;
  if (WIDE.has(lower))
    return longhands.map((longhand) => [longhand, lower, false]);
  const parts = words(value);
  const sides = expandSides(name, parts);
  if (sides !== undefined) return sides;
  if (name === "white-space") {
    const found = WHITE_SPACE[lower];
    return found == null
      ? null
      : [
          ["white-space-collapse", found[0], false],
          ["text-wrap-mode", found[1], false],
        ];
  }
  if (name === "text-decoration") return expandDecoration(parts);
  if (name === "background") return expandBackground(parts);
  if (name === "border") {
    const sides = expandBorder(
      SIDES.map((side) => sideLonghands(side)),
      parts,
    );
    return sides == null ? null : [...sides, ...implicitAll(BORDER_IMAGE)];
  }
  return expandBorder([longhands], parts);
}

export class PropertySet {
  static parse(
    declarations: Iterable<{
      name: string;
      value: string;
      isImportant: boolean;
    }>,
  ): PropertySet {
    const set = new PropertySet();
    for (const { name, value, isImportant } of declarations)
      set.parseAndSet(name, value, isImportant);
    return set;
  }

  readonly list: Array<Property> = [];

  private borderValue(found: Array<Property>): string {
    const first = SHORTHANDS["border-top"] ?? [];
    const isSame = SIDES.every((side) =>
      sideLonghands(side).every(
        (longhand, index) =>
          this.get(longhand)?.value === this.get(first[index] ?? "")?.value,
      ),
    );
    const images = found.slice(12);
    if (!isSame || images.some((property) => !property.isImplicit)) return "";
    return joined(found.slice(0, 3));
  }

  private shorthand(name: string, isImportant: boolean): string {
    const longhands = SHORTHANDS[name] ?? [];
    const found: Array<Property> = [];
    for (const longhand of longhands) {
      const property = this.get(longhand);
      if (property?.isImportant !== isImportant) return "";
      found.push(property);
    }
    const wide = wideValue(found);
    if (wide != null) return wide;
    const values = found.map((property) => property.value);
    if (BOXES[name] != null) return boxValue(values);
    if (PAIRS[name] != null)
      return values[0] === values[1] ? (values[0] ?? "") : values.join(" ");
    if (name === "white-space") return whitespaceValue(values);
    if (name === "border") return this.borderValue(found);
    return joined(found);
  }

  private shorthandFor(
    property: Property,
    tried: Set<string>,
    serialized: Set<string>,
  ): string | null {
    const owners = OWNERS.get(property.name) ?? [];
    for (const shorthand of owners) {
      if (tried.has(shorthand)) continue;
      tried.add(shorthand);
      const longhands = SHORTHANDS[shorthand] ?? [];
      if (longhands.some((longhand) => serialized.has(longhand))) continue;
      const value = this.shorthand(shorthand, property.isImportant);
      if (value === "") continue;
      for (const longhand of longhands) serialized.add(longhand);
      return `${shorthand}: ${value}`;
    }
    return null;
  }

  copy(): PropertySet {
    const copied = new PropertySet();
    for (const property of this.list) copied.list.push({ ...property });
    return copied;
  }

  get isEmpty(): boolean {
    return this.list.length === 0;
  }

  get(name: string): Property | undefined {
    return this.list.find((property) => property.name === name);
  }

  value(name: string): string | undefined {
    return this.get(name)?.value;
  }

  set(
    name: string,
    value: string,
    isImportant = false,
    isImplicit = false,
  ): void {
    const existing = this.get(name);
    if (existing == null)
      this.list.push({ name, value, isImportant, isImplicit });
    else {
      existing.value = value;
      existing.isImportant = isImportant;
      existing.isImplicit = isImplicit;
    }
  }

  parseAndSet(rawName: string, value: string, isImportant = false): void {
    const lowered = rawName.startsWith("--") ? rawName : rawName.toLowerCase();
    const name = ALIASES[lowered] ?? lowered;
    const longhands = expand(name, value);
    if (longhands == null) {
      this.set(name, canonical(name, value), isImportant);
      return;
    }
    for (const [longhand, part, isImplicit] of longhands)
      this.set(longhand, part, isImportant, isImplicit);
  }

  remove(name: string): void {
    const index = this.list.findIndex((property) => property.name === name);
    if (index !== -1) this.list.splice(index, 1);
  }

  removeAll(names: Iterable<string>): void {
    for (const name of names) {
      this.remove(name);
      const longhands = SHORTHANDS[name] ?? [];
      for (const longhand of longhands) this.remove(longhand);
    }
  }

  mergeAndOverride(other: PropertySet): void {
    for (const property of other.list)
      this.set(
        property.name,
        property.value,
        property.isImportant,
        property.isImplicit,
      );
  }

  asText(): string {
    const serialized = new Set<string>();
    const tried = new Set<string>();
    const out: Array<string> = [];
    for (const property of this.list) {
      if (serialized.has(property.name)) continue;
      const declaration =
        this.shorthandFor(property, tried, serialized) ??
        `${property.name}: ${property.value}`;
      out.push(`${declaration}${property.isImportant ? " !important" : ""};`);
    }
    return out.join(" ");
  }
}
