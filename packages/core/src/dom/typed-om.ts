import { DOMException } from "#web/events";

const CATEGORIES: Record<string, Array<string>> = {
  length: [
    "em",
    "ex",
    "ch",
    "ic",
    "cap",
    "rem",
    "rex",
    "rch",
    "ric",
    "rcap",
    "lh",
    "rlh",
    "vw",
    "vh",
    "vi",
    "vb",
    "vmin",
    "vmax",
    "svw",
    "svh",
    "svi",
    "svb",
    "svmin",
    "svmax",
    "lvw",
    "lvh",
    "lvi",
    "lvb",
    "lvmin",
    "lvmax",
    "dvw",
    "dvh",
    "dvi",
    "dvb",
    "dvmin",
    "dvmax",
    "cqw",
    "cqh",
    "cqi",
    "cqb",
    "cqmin",
    "cqmax",
    "cm",
    "mm",
    "q",
    "in",
    "pt",
    "pc",
    "px",
  ],
  angle: ["deg", "grad", "rad", "turn"],
  time: ["s", "ms"],
  frequency: ["hz", "khz"],
  resolution: ["dpi", "dpcm", "dppx", "x"],
  flex: ["fr"],
  percent: ["percent"],
};

const CANONICAL: Record<string, number> = {
  px: 1,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  in: 96,
  pt: 96 / 72,
  pc: 16,
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
  s: 1,
  ms: 0.001,
  hz: 1,
  khz: 1000,
  dppx: 1,
  x: 1,
  dpi: 1 / 96,
  dpcm: 2.54 / 96,
};

const SPELLING: Record<string, string> = { q: "Q", hz: "Hz", khz: "kHz" };

const CATEGORY = new Map<string, string>();
for (const [category, units] of Object.entries(CATEGORIES))
  for (const unit of units) CATEGORY.set(unit, category);

function unitOf(unit: string, context: string): string {
  const lower = unit.toLowerCase();
  if (lower === "number") return "number";
  if (lower === "%" || lower === "percent") return "percent";
  if (CATEGORY.has(lower)) return SPELLING[lower] ?? lower;
  throw new TypeError(`Failed to ${context}: Invalid unit: ${unit}`);
}

function finite(value: unknown, context: string): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(
      `Failed to ${context}: The provided double value is non-finite.`,
    );
  return number;
}

export class CSSStyleValue {
  static parse(..._args: Array<string>): CSSStyleValue {
    throw new DOMException(
      "Parsing CSS style values isn't supported.",
      "NotSupportedError",
    );
  }

  toString(): string {
    return "";
  }
}

export class CSSNumericValue extends CSSStyleValue {
  static override parse(...args: Array<string>): CSSUnitValue {
    const match =
      /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]*)\s*$/i.exec(
        String(args[0]),
      );
    if (match == null)
      throw new DOMException(
        "Failed to execute 'parse' on 'CSSNumericValue': Invalid math expression",
        "SyntaxError",
      );
    const [, number = "0", unit = ""] = match;
    return new CSSUnitValue(Number(number), unit === "" ? "number" : unit);
  }
}

export class CSSUnitValue extends CSSNumericValue {
  private number: number;
  readonly unit: string;

  constructor(value: number, unit: string) {
    super();
    this.number = finite(value, "construct 'CSSUnitValue'");
    this.unit = unitOf(unit, "construct 'CSSUnitValue'");
  }

  get value(): number {
    return this.number;
  }

  set value(value: number) {
    this.number = finite(value, "set the 'value' property on 'CSSUnitValue'");
  }

  type(): Record<string, number> {
    const unit = this.unit.toLowerCase();
    const category = CATEGORY.get(unit);
    return category == null ? {} : { [category]: 1 };
  }

  equals(...values: Array<CSSNumericValue>): boolean {
    return values.every(
      (value) =>
        value instanceof CSSUnitValue &&
        value.unit === this.unit &&
        value.value === this.value,
    );
  }

  to(unit: string): CSSUnitValue {
    const target = unitOf(unit, "execute 'to' on 'CSSNumericValue'");
    const from = this.unit.toLowerCase();
    const to = target.toLowerCase();
    if (from === to) return new CSSUnitValue(this.value, target);
    const scale = CANONICAL[from];
    const into = CANONICAL[to];
    if (
      scale == null ||
      into == null ||
      CATEGORY.get(from) !== CATEGORY.get(to)
    )
      throw new TypeError(
        "Failed to execute 'to' on 'CSSNumericValue': Cannot convert to the given unit.",
      );
    return new CSSUnitValue((this.value * scale) / into, target);
  }

  override toString(): string {
    if (this.unit === "number") return String(this.number);
    if (this.unit === "percent") return `${this.number}%`;
    return `${this.number}${this.unit}`;
  }
}

export function percent(value: number): CSSUnitValue {
  return new CSSUnitValue(value, "percent");
}

function escape(ident: string): string {
  const text = ident;
  let out = "";
  for (const [index, char] of [...text].entries()) {
    const code = char.codePointAt(0) ?? 0;
    const isFirstDigit =
      (index === 0 || (index === 1 && text.startsWith("-"))) &&
      code >= 0x30 &&
      code <= 0x39;
    if (code === 0) out += "�";
    else if (isFirstDigit || code === 0x7f || (code >= 1 && code <= 0x1f))
      out += `\\${code.toString(16)} `;
    else if (index === 0 && char === "-" && text.length === 1)
      out += `\\${char}`;
    else if (
      char === "-" ||
      char === "_" ||
      code >= 0x80 ||
      /[\dA-Z]/i.test(char)
    )
      out += char;
    else out += `\\${char}`;
  }
  return out;
}

export function cssNamespace(
  isSupported: (name: string, value?: string) => boolean,
): Record<string, unknown> {
  const namespace: Record<string, unknown> = {
    escape,
    supports(...args: Array<unknown>): boolean {
      if (args.length === 0)
        throw new TypeError(
          "Failed to execute 'supports' on 'CSS': 1 argument required, but only 0 present.",
        );
      if (args.length >= 2)
        return isSupported(String(args[0]), String(args[1]));
      const condition = String(args[0]);
      return isSupported(condition) || isSupported(`(${condition})`);
    },
    number: (value: number) => new CSSUnitValue(value, "number"),
    percent,
  };
  for (const units of Object.values(CATEGORIES))
    for (const unit of units)
      if (unit !== "percent") {
        const name = SPELLING[unit] ?? unit;
        namespace[name] = (value: number) => new CSSUnitValue(value, name);
      }
  return namespace;
}
