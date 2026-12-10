import { DOMException } from "#web/events";
import { DOMMatrix, DOMMatrixReadOnly, setMatrix2D } from "#web/geometry";

const CATEGORIES: Record<string, Array<string>> = {
  length: `em ex ch ic cap rem rex rch ric rcap lh rlh vw vh vi vb vmin vmax
    svw svh svi svb svmin svmax lvw lvh lvi lvb lvmin lvmax dvw dvh dvi dvb
    dvmin dvmax cqw cqh cqi cqb cqmin cqmax cm mm q in pt pc px`.split(/\s+/),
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

const RESOLVABLE = new Set(["px", "deg", "s", "hz", "dppx", "number"]);

const CANONICAL_UNIT: Record<string, string> = {
  length: "px",
  angle: "deg",
  time: "s",
  frequency: "hz",
  resolution: "dppx",
};

const SPELLING: Record<string, string> = { q: "Q", hz: "Hz", khz: "kHz" };

const CATEGORY = new Map<string, string>();
for (const [category, units] of Object.entries(CATEGORIES))
  for (const unit of units) CATEGORY.set(unit, category);

export function categoryOf(unit: string): string | null {
  return unit === "number" ? "number" : (CATEGORY.get(unit) ?? null);
}

function unitOf(unit: string, context: string): string {
  const lower = unit.toLowerCase();
  if (lower === "number") return "number";
  if (lower === "%" || lower === "percent") return "percent";
  if (CATEGORY.has(lower)) return lower;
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

export function formatNumber(value: number): string {
  if (value === 0) return "0";
  const [mantissa = "", power = "0"] = value.toExponential(5).split("e", 2);
  const exponent = Number(power);
  if (exponent < -4 || exponent >= 6)
    return `${Number(mantissa)}e${exponent < 0 ? "-" : "+"}${String(Math.abs(exponent)).padStart(2, "0")}`;
  return String(Number(value.toFixed(Math.max(0, 5 - exponent))));
}

export function unitText(value: number, unit: string): string {
  const suffix = unit === "number" ? "" : unit === "percent" ? "%" : unit;
  return `${formatNumber(value)}${suffix}`;
}

const TOKEN = Symbol("typed-om");

function illegal(name: string): TypeError {
  return new TypeError(`Failed to construct '${name}': Illegal constructor`);
}

export function missing(
  context: string,
  needed: number,
  given: number,
): TypeError {
  return new TypeError(
    `Failed to ${context}: ${needed} argument${needed === 1 ? "" : "s"} required, but only ${given} present.`,
  );
}

function enumerable(target: object, skip: Array<string>): void {
  for (const key of Object.getOwnPropertyNames(target)) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor == null || skip.includes(key)) continue;
    Object.defineProperty(target, key, { ...descriptor, enumerable: true });
  }
}

export function webIdl(
  type: { prototype: object },
  name: string,
  length: number,
  lengths: Record<string, number> = {},
): void {
  const { prototype } = type;
  enumerable(prototype, ["constructor"]);
  enumerable(type, ["length", "name", "prototype"]);
  for (const [key, value] of Object.entries(lengths)) {
    const method: unknown =
      Reflect.get(prototype, key) ?? Reflect.get(type, key);
    if (typeof method === "function")
      Object.defineProperty(method, "length", { value });
  }
  Object.defineProperty(prototype, Symbol.toStringTag, {
    configurable: true,
    value: name,
  });
  Object.defineProperties(type, {
    name: { value: name },
    length: { value: length },
  });
}

function isIndex(key: string | symbol): key is string {
  return typeof key === "string" && /^(?:0|[1-9]\d{0,9})$/.test(key);
}

function indexed<T extends object>(
  target: T,
  items: (self: T) => ReadonlyArray<unknown>,
  write: (self: T, index: number, value: unknown) => void,
): T {
  const proxy: T = new Proxy(target, {
    get(object, key, receiver) {
      return isIndex(key)
        ? items(proxy)[Number(key)]
        : Reflect.get(object, key, receiver);
    },
    has(object, key) {
      return isIndex(key)
        ? Number(key) < items(proxy).length
        : Reflect.has(object, key);
    },
    set(object, key, value, receiver) {
      if (!isIndex(key)) return Reflect.set(object, key, value, receiver);
      write(proxy, Number(key), value);
      return true;
    },
    ownKeys(object) {
      return [
        ...items(proxy).map((_, index) => String(index)),
        ...Reflect.ownKeys(object),
      ];
    },
    getOwnPropertyDescriptor(object, key) {
      if (!isIndex(key)) return Reflect.getOwnPropertyDescriptor(object, key);
      const list = items(proxy);
      const index = Number(key);
      return index < list.length
        ? {
            value: list[index],
            writable: true,
            enumerable: true,
            configurable: true,
          }
        : undefined;
    },
  });
  return proxy;
}

function listWriter<T>(
  owner: string,
  lists: WeakMap<object, Array<T>>,
  convert: (value: unknown, context: string) => T,
): (self: object, index: number, value: unknown) => void {
  return (self, index, value) => {
    const list = lists.get(self) ?? [];
    const context = `set an indexed property [${index}] on '${owner}'`;
    if (index > list.length)
      throw new RangeError(
        `Failed to ${context}: The index provided (${index}) is outside the range [0, ${list.length}].`,
      );
    list[index] = convert(value, context);
  };
}

function iterable(type: { prototype: object }): void {
  for (const name of ["entries", "keys", "values", "forEach"] as const)
    Object.defineProperty(type.prototype, name, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: Reflect.get(Array.prototype, name) as unknown,
    });
  Object.defineProperty(type.prototype, Symbol.iterator, {
    configurable: true,
    writable: true,
    value: Array.prototype.values,
  });
}

function sequence(value: unknown, context: string): Array<unknown> {
  if (
    typeof value !== "object" ||
    value == null ||
    typeof Reflect.get(value, Symbol.iterator) !== "function"
  )
    throw new TypeError(
      `Failed to ${context}: The provided value cannot be converted to a sequence.`,
    );
  return [...(value as Iterable<unknown>)];
}

const texts = new WeakMap<object, string>();
const owners = new WeakMap<object, string>();

export class CSSStyleValue {
  constructor(...args: Array<unknown>) {
    if (args[0] !== TOKEN) throw illegal(new.target.name);
  }

  toString(): string {
    return styleText(this);
  }
}

export function unsupported(text: string, property: string): CSSStyleValue {
  const value = new CSSStyleValue(TOKEN);
  texts.set(value, text);
  owners.set(value, property);
  return value;
}

export function ownerOf(value: CSSStyleValue): string | null {
  return owners.get(value) ?? null;
}

type NumericType = { exponents: Record<string, number>; hint: string | null };

const BASE_TYPES = [
  "length",
  "angle",
  "time",
  "frequency",
  "resolution",
  "flex",
  "percent",
];

function nonZero(exponents: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const base of BASE_TYPES) {
    const exponent = exponents[base] ?? 0;
    if (exponent !== 0) out[base] = exponent;
  }
  return out;
}

function haveSameExponents(
  a: Record<string, number>,
  b: Record<string, number>,
): boolean {
  return BASE_TYPES.every((base) => (a[base] ?? 0) === (b[base] ?? 0));
}

function withHint(type: NumericType, hint: string): NumericType {
  const exponents = { ...type.exponents };
  exponents[hint] = (exponents[hint] ?? 0) + (exponents.percent ?? 0);
  if (hint !== "percent") exponents.percent = 0;
  return { exponents, hint };
}

function hinted(
  a: NumericType,
  b: NumericType,
): [NumericType, NumericType] | null {
  if (a.hint != null && b.hint != null && a.hint !== b.hint) return null;
  return [
    b.hint != null && a.hint == null ? withHint(a, b.hint) : a,
    a.hint != null && b.hint == null ? withHint(b, a.hint) : b,
  ];
}

function addTypes(a: NumericType, b: NumericType): NumericType | null {
  const pair = hinted(a, b);
  if (pair == null) return null;
  const [left, right] = pair;
  if (haveSameExponents(left.exponents, right.exponents)) return left;
  const hasPercent = pair.some((type) => (type.exponents.percent ?? 0) !== 0);
  const hasOther = pair.some((type) =>
    BASE_TYPES.some(
      (base) => base !== "percent" && (type.exponents[base] ?? 0) !== 0,
    ),
  );
  if (!hasPercent || !hasOther) return null;
  for (const hint of BASE_TYPES) {
    if (hint === "percent") continue;
    const x = withHint(left, hint);
    if (haveSameExponents(x.exponents, withHint(right, hint).exponents))
      return x;
  }
  return null;
}

function multiplyTypes(a: NumericType, b: NumericType): NumericType | null {
  const pair = hinted(a, b);
  if (pair == null) return null;
  const [left, right] = pair;
  const exponents: Record<string, number> = {};
  for (const base of BASE_TYPES)
    exponents[base] =
      (left.exponents[base] ?? 0) + (right.exponents[base] ?? 0);
  return { exponents, hint: left.hint ?? right.hint };
}

type MathOp = "sum" | "product" | "min" | "max" | "negate" | "invert" | "clamp";
type MathNode = { op: MathOp; items: Array<CSSNumericValue> };

const mathNodes = new WeakMap<object, MathNode>();

export function mathOf(value: unknown): MathNode | null {
  return typeof value === "object" && value != null
    ? (mathNodes.get(value) ?? null)
    : null;
}

function typeOf(value: CSSNumericValue): NumericType | null {
  if (value instanceof CSSUnitValue) {
    const category = categoryOf(value.unit);
    return {
      exponents:
        category == null || category === "number" ? {} : { [category]: 1 },
      hint: null,
    };
  }
  const node = mathOf(value);
  if (node == null) return null;
  const [first, ...rest] = node.items.map((item) => typeOf(item));
  if (first == null) return null;
  if (node.op === "negate") return first;
  if (node.op === "invert")
    return {
      exponents: Object.fromEntries(
        BASE_TYPES.map((base) => [base, -(first.exponents[base] ?? 0)]),
      ),
      hint: first.hint,
    };
  const combine = node.op === "product" ? multiplyTypes : addTypes;
  let result: NumericType | null = first;
  for (const type of rest)
    result = result == null || type == null ? null : combine(result, type);
  return result;
}

export function baseOf(value: CSSNumericValue): string | null {
  const type = typeOf(value);
  if (type == null || type.hint != null) return null;
  const entries = Object.entries(nonZero(type.exponents));
  const [entry] = entries;
  if (entry == null) return "number";
  return entries.length === 1 && entry[1] === 1 ? entry[0] : null;
}

export function isLengthOrPercent(value: CSSNumericValue): boolean {
  const type = typeOf(value);
  if (type == null) return false;
  const exponents = nonZero(type.exponents);
  if (Object.keys(exponents).length !== 1) return false;
  return (
    (exponents.length === 1 && (type.hint ?? "length") === "length") ||
    (exponents.percent === 1 && type.hint == null)
  );
}

function rectify(value: unknown, context: string): CSSNumericValue {
  return value instanceof CSSNumericValue
    ? value
    : new CSSUnitValue(finite(value, context), "number");
}

function negate(value: CSSNumericValue): CSSNumericValue {
  if (value instanceof CSSUnitValue)
    return new CSSUnitValue(-value.value, value.unit);
  const node = mathOf(value);
  return node?.op === "negate" && node.items[0] != null
    ? node.items[0]
    : new CSSMathNegate(value);
}

function invert(value: CSSNumericValue, context: string): CSSNumericValue {
  if (value instanceof CSSUnitValue && value.unit === "number") {
    if (value.value === 0)
      throw new RangeError(`Failed to ${context}: Can't divide-by-zero`);
    return new CSSUnitValue(1 / value.value, "number");
  }
  const node = mathOf(value);
  return node?.op === "invert" && node.items[0] != null
    ? node.items[0]
    : new CSSMathInvert(value);
}

function haveSameUnit(
  values: Array<CSSNumericValue>,
): values is Array<CSSUnitValue> {
  const [first] = values;
  return (
    first instanceof CSSUnitValue &&
    values.every(
      (value) => value instanceof CSSUnitValue && value.unit === first.unit,
    )
  );
}

function math(
  op: MathOp,
  items: Array<CSSNumericValue>,
  context: string | null = null,
): CSSMathValue {
  const value: CSSMathValue = Reflect.construct(mathClass(op), [TOKEN]);
  mathNodes.set(value, { op, items });
  if (context != null && typeOf(value) == null)
    throw new TypeError(`Failed to ${context}: Incompatible types`);
  return value;
}

export function makeMath(
  op: MathOp,
  items: Array<CSSNumericValue>,
): CSSMathValue | null {
  const value = math(op, items);
  return typeOf(value) == null ? null : value;
}

type SumItem = { value: number; units: Record<string, number> };

function unitsKey(units: Record<string, number>): string {
  return JSON.stringify(
    Object.entries(units).toSorted(([a], [b]) => a.localeCompare(b)),
  );
}

function unitSum(value: CSSUnitValue): Array<SumItem> {
  const { unit } = value;
  const category = categoryOf(unit);
  const canonical = category == null ? null : CANONICAL_UNIT[category];
  const scale = CANONICAL[unit];
  if (canonical != null && scale != null)
    return [{ value: value.value * scale, units: { [canonical]: 1 } }];
  return [
    { value: value.value, units: unit === "number" ? {} : { [unit]: 1 } },
  ];
}

function addSums(lists: Array<Array<SumItem>>): Array<SumItem> {
  const out: Array<SumItem> = [];
  for (const item of lists.flat()) {
    const same = out.find(
      (entry) => unitsKey(entry.units) === unitsKey(item.units),
    );
    if (same == null) out.push({ ...item });
    else same.value += item.value;
  }
  return out;
}

function multiplyUnits(
  left: Record<string, number>,
  right: Record<string, number>,
): Record<string, number> {
  const units = { ...left };
  for (const [unit, power] of Object.entries(right))
    units[unit] = (units[unit] ?? 0) + power;
  return Object.fromEntries(
    Object.entries(units).filter(([, power]) => power !== 0),
  );
}

function multiplySums(lists: Array<Array<SumItem>>): Array<SumItem> {
  let out: Array<SumItem> = [{ value: 1, units: {} }];
  for (const list of lists)
    out = out.flatMap((left) =>
      list.map((right) => ({
        value: left.value * right.value,
        units: multiplyUnits(left.units, right.units),
      })),
    );
  return out;
}

function onlyItem<T>(list: Array<T> | undefined): T | null {
  const [item, extra] = list ?? [];
  return extra == null ? (item ?? null) : null;
}

function pick(op: string, values: Array<number>): number {
  const [lower = 0, middle = 0, upper = 0] = values;
  if (op === "min") return Math.min(...values);
  return op === "max"
    ? Math.max(...values)
    : Math.max(lower, Math.min(middle, upper));
}

function extremeSums(
  op: string,
  lists: Array<Array<SumItem>>,
): Array<SumItem> | null {
  const singles: Array<SumItem> = [];
  for (const list of lists) {
    const item = onlyItem(list);
    if (item == null) return null;
    singles.push(item);
  }
  const [first] = singles;
  if (
    first == null ||
    singles.some((item) => unitsKey(item.units) !== unitsKey(first.units))
  )
    return null;
  return [
    {
      value: pick(
        op,
        singles.map((item) => item.value),
      ),
      units: first.units,
    },
  ];
}

function sumValue(value: CSSNumericValue): Array<SumItem> | null {
  if (value instanceof CSSUnitValue) return unitSum(value);
  const node = mathOf(value);
  if (node == null) return null;
  const lists: Array<Array<SumItem>> = [];
  for (const item of node.items) {
    const list = sumValue(item);
    if (list == null) return null;
    lists.push(list);
  }
  switch (node.op) {
    case "sum": {
      return addSums(lists);
    }
    case "negate": {
      return (lists[0] ?? []).map((item) => ({ ...item, value: -item.value }));
    }
    case "invert": {
      const item = onlyItem(lists[0]);
      return item == null
        ? null
        : [
            {
              value: 1 / item.value,
              units: multiplyUnits(
                {},
                Object.fromEntries(
                  Object.entries(item.units).map(([unit, power]) => [
                    unit,
                    -power,
                  ]),
                ),
              ),
            },
          ];
    }
    case "product": {
      return multiplySums(lists);
    }
    default: {
      return extremeSums(node.op, lists);
    }
  }
}

function unitFromSum(item: SumItem): CSSUnitValue | null {
  const entries = Object.entries(item.units);
  const [entry] = entries;
  if (entry == null) return new CSSUnitValue(item.value, "number");
  return entries.length === 1 && entry[1] === 1
    ? new CSSUnitValue(item.value, entry[0])
    : null;
}

function convert(value: CSSUnitValue, unit: string): CSSUnitValue | null {
  if (value.unit === unit) return new CSSUnitValue(value.value, unit);
  const from = CANONICAL[value.unit];
  const to = CANONICAL[unit];
  if (from == null || to == null || categoryOf(value.unit) !== categoryOf(unit))
    return null;
  return new CSSUnitValue((value.value * from) / to, unit);
}

function conversionUnit(value: unknown, context: string): string {
  const unit = String(value).toLowerCase();
  const target = unit === "%" ? "percent" : unit;
  if (categoryOf(target) == null)
    throw new DOMException(
      `Failed to ${context}: Invalid unit for conversion`,
      "SyntaxError",
    );
  return target;
}

function areEqual(a: CSSNumericValue, b: CSSNumericValue): boolean {
  if (a instanceof CSSUnitValue || b instanceof CSSUnitValue)
    return (
      a instanceof CSSUnitValue &&
      b instanceof CSSUnitValue &&
      a.unit === b.unit &&
      a.value === b.value
    );
  const left = mathOf(a);
  const right = mathOf(b);
  if (left == null || right == null) return false;
  return (
    left.op === right.op &&
    left.items.length === right.items.length &&
    left.items.every((item, index) => {
      const other = right.items[index];
      return other != null && areEqual(item, other);
    })
  );
}

function executing(method: string): string {
  return `execute '${method}' on 'CSSNumericValue'`;
}

function combined(
  self: CSSNumericValue,
  op: "sum" | "product" | "min" | "max",
  values: Array<CSSNumericValue>,
): Array<CSSNumericValue> {
  const node = mathOf(self);
  return [...(node?.op === op ? node.items : [self]), ...values];
}

function extreme(
  self: CSSNumericValue,
  op: "min" | "max",
  args: Array<unknown>,
): CSSNumericValue {
  const context = executing(op);
  const values = combined(
    self,
    op,
    args.map((value) => rectify(value, context)),
  );
  if (haveSameUnit(values))
    return new CSSUnitValue(
      Math[op](...values.map((value) => value.value)),
      values[0]?.unit ?? "number",
    );
  return math(op, values, context);
}

export class CSSNumericValue extends CSSStyleValue {
  static parse(...args: Array<unknown>): CSSNumericValue {
    if (args.length === 0)
      throw missing("execute 'parse' on 'CSSNumericValue'", 1, 0);
    const parsed = parseNumeric(String(args[0]));
    if (parsed == null)
      throw new DOMException(
        "Failed to execute 'parse' on 'CSSNumericValue': Invalid math expression",
        "SyntaxError",
      );
    return parsed;
  }

  add(...args: Array<unknown>): CSSNumericValue {
    const context = executing("add");
    const values = combined(
      this,
      "sum",
      args.map((value) => rectify(value, context)),
    );
    if (!haveSameUnit(values)) return math("sum", values, context);
    let total = 0;
    for (const value of values) total += value.value;
    return new CSSUnitValue(total, values[0]?.unit ?? "number");
  }

  sub(...args: Array<unknown>): CSSNumericValue {
    const context = executing("sub");
    return this.add(...args.map((value) => negate(rectify(value, context))));
  }

  mul(...args: Array<unknown>): CSSNumericValue {
    const context = executing("mul");
    const values = combined(
      this,
      "product",
      args.map((value) => rectify(value, context)),
    );
    const units = values.filter(
      (value): value is CSSUnitValue => value instanceof CSSUnitValue,
    );
    const dimensions = units.filter((value) => value.unit !== "number");
    if (units.length !== values.length || dimensions.length > 1)
      return math("product", values, context);
    let product = 1;
    for (const value of units) product *= value.value;
    return new CSSUnitValue(product, dimensions[0]?.unit ?? "number");
  }

  div(...args: Array<unknown>): CSSNumericValue {
    const context = executing("div");
    return this.mul(
      ...args.map((value) => invert(rectify(value, context), context)),
    );
  }

  min(...args: Array<unknown>): CSSNumericValue {
    return extreme(this, "min", args);
  }

  max(...args: Array<unknown>): CSSNumericValue {
    return extreme(this, "max", args);
  }

  equals(...args: Array<unknown>): boolean {
    const context = executing("equals");
    return args.every((value) => areEqual(this, rectify(value, context)));
  }

  to(...args: Array<unknown>): CSSUnitValue {
    const context = executing("to");
    if (args.length === 0) throw missing(context, 1, 0);
    const target = conversionUnit(args[0], context);
    const [item, extra] = sumValue(this) ?? [];
    const single = item == null || extra != null ? null : unitFromSum(item);
    const converted = single == null ? null : convert(single, target);
    if (converted == null)
      throw new TypeError(
        `Failed to ${context}: Cannot convert to ${String(args[0])}`,
      );
    return converted;
  }

  toSum(...args: Array<unknown>): CSSMathValue {
    const context = executing("toSum");
    const units = args.map((value) => conversionUnit(value, context));
    const terms: Array<CSSUnitValue> = [];
    const items = sumValue(this) ?? [{ value: 0, units: { "": 2 } }];
    for (const item of items) {
      const value = unitFromSum(item);
      if (value == null)
        throw new TypeError(
          `Failed to ${context}: Invalid value for conversion`,
        );
      terms.push(value);
    }
    if (units.length === 0)
      return math(
        "sum",
        terms.toSorted((a, b) => a.unit.localeCompare(b.unit)),
      );
    let remaining = terms;
    const out = units.map((unit) => {
      let total = 0;
      const kept: Array<CSSUnitValue> = [];
      for (const value of remaining) {
        const converted = convert(value, unit);
        if (converted == null) kept.push(value);
        else total += converted.value;
      }
      remaining = kept;
      return new CSSUnitValue(total, unit);
    });
    if (remaining.length > 0)
      throw new TypeError(
        `Failed to ${context}: There were leftover terms that were not converted`,
      );
    return math("sum", out);
  }

  type(): Record<string, number | string> {
    const type = typeOf(this);
    if (type == null) return {};
    const out: Record<string, number | string> = nonZero(type.exponents);
    if (type.hint != null) out.percentHint = type.hint;
    return out;
  }
}

const unitValues = new WeakMap<object, { value: number; unit: string }>();

function unitState(value: object): { value: number; unit: string } {
  const state = unitValues.get(value);
  if (state == null) throw new TypeError("Illegal invocation");
  return state;
}

export class CSSUnitValue extends CSSNumericValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSUnitValue'";
    if (args.length < 2) throw missing(context, 2, args.length);
    unitValues.set(this, {
      value: finite(args[0], context),
      unit: unitOf(String(args[1]), context),
    });
  }

  get value(): number {
    return unitState(this).value;
  }

  set value(value: number) {
    unitState(this).value = finite(
      value,
      "set the 'value' property on 'CSSUnitValue'",
    );
  }

  get unit(): string {
    return unitState(this).unit;
  }
}

const numericItems = new WeakMap<object, Array<CSSNumericValue>>();

export class CSSNumericArray {
  constructor(...args: Array<unknown>) {
    const [token, values] = args;
    if (token !== TOKEN || !Array.isArray(values))
      throw illegal("CSSNumericArray");
    const proxy = indexed(
      this,
      (self) => numericItems.get(self) ?? [],
      (_, index) => {
        throw new TypeError(
          `Failed to set an indexed property [${index}] on 'CSSNumericArray': Indexed property setter is not supported.`,
        );
      },
    );
    numericItems.set(proxy, values as Array<CSSNumericValue>);
    return proxy;
  }

  get length(): number {
    return numericItems.get(this)?.length ?? 0;
  }
}

const arrays = new WeakMap<object, CSSNumericArray>();

function valuesOf(value: object): CSSNumericArray {
  let array = arrays.get(value);
  if (array == null) {
    array = new CSSNumericArray(TOKEN, mathOf(value)?.items ?? []);
    arrays.set(value, array);
  }
  return array;
}

function itemOf(value: object, index: number): CSSNumericValue {
  const item = mathOf(value)?.items[index];
  if (item == null) throw new TypeError("Illegal invocation");
  return item;
}

export class CSSMathValue extends CSSNumericValue {
  get operator(): string {
    return mathOf(this)?.op ?? "";
  }
}

function construct(
  self: CSSMathValue,
  name: string,
  op: MathOp,
  args: Array<unknown>,
  arity: number,
): void {
  if (args[0] === TOKEN) return;
  const context = `construct '${name}'`;
  if (args.length < arity) throw missing(context, arity, args.length);
  const items = args.map((value) => rectify(value, context));
  if (items.length === 0)
    throw new DOMException(
      `Failed to ${context}: Arguments can't be empty`,
      "SyntaxError",
    );
  mathNodes.set(self, {
    op,
    items: arity === 0 ? items : items.slice(0, arity),
  });
  if (typeOf(self) == null)
    throw new TypeError(`Failed to ${context}: Incompatible types`);
}

export class CSSMathSum extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathSum", "sum", args, 0);
  }

  get values(): CSSNumericArray {
    return valuesOf(this);
  }
}

export class CSSMathProduct extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathProduct", "product", args, 0);
  }

  get values(): CSSNumericArray {
    return valuesOf(this);
  }
}

export class CSSMathMin extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathMin", "min", args, 0);
  }

  get values(): CSSNumericArray {
    return valuesOf(this);
  }
}

export class CSSMathMax extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathMax", "max", args, 0);
  }

  get values(): CSSNumericArray {
    return valuesOf(this);
  }
}

export class CSSMathNegate extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathNegate", "negate", args, 1);
  }

  get value(): CSSNumericValue {
    return itemOf(this, 0);
  }
}

export class CSSMathInvert extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathInvert", "invert", args, 1);
  }

  get value(): CSSNumericValue {
    return itemOf(this, 0);
  }
}

export class CSSMathClamp extends CSSMathValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    construct(this, "CSSMathClamp", "clamp", args, 3);
  }

  get lower(): CSSNumericValue {
    return itemOf(this, 0);
  }

  get value(): CSSNumericValue {
    return itemOf(this, 1);
  }

  get upper(): CSSNumericValue {
    return itemOf(this, 2);
  }
}

function mathClass(op: MathOp): new (token: symbol) => CSSMathValue {
  return {
    sum: CSSMathSum,
    product: CSSMathProduct,
    min: CSSMathMin,
    max: CSSMathMax,
    negate: CSSMathNegate,
    invert: CSSMathInvert,
    clamp: CSSMathClamp,
  }[op];
}

function joinMath(node: MathNode): string {
  const [operator, inverse, flipped] =
    node.op === "sum" ? ["+", "-", "negate"] : ["*", "/", "invert"];
  let body = "";
  for (const [index, item] of node.items.entries()) {
    const child = mathOf(item);
    if (index === 0) body += serializeMath(item, true, false);
    else if (child?.op === flipped)
      body += ` ${inverse} ${serializeMath(child.items[0], true, false)}`;
    else body += ` ${operator} ${serializeMath(item, true, false)}`;
  }
  return body;
}

function serializeMath(
  value: CSSNumericValue | undefined,
  isNested: boolean,
  isParenless: boolean,
): string {
  if (value == null) return "";
  const node = mathOf(value);
  if (node == null) return styleText(value);
  if (["min", "max", "clamp"].includes(node.op))
    return `${node.op}(${node.items.map((item) => serializeMath(item, true, true)).join(", ")})`;
  const [child] = node.items;
  const prefix = { negate: "-", invert: "1 / " }[node.op as string];
  const body =
    prefix == null
      ? joinMath(node)
      : `${prefix}${serializeMath(child, true, false)}`;
  if (!isNested) return `calc(${body})`;
  return isParenless ? body : `(${body})`;
}

export function escapeIdent(ident: string): string {
  let out = "";
  for (const [index, char] of [...ident].entries()) {
    const code = char.codePointAt(0) ?? 0;
    const isFirstDigit =
      (index === 0 || (index === 1 && ident.startsWith("-"))) &&
      code >= 0x30 &&
      code <= 0x39;
    if (code === 0) out += "�";
    else if (isFirstDigit || code === 0x7f || (code >= 1 && code <= 0x1f))
      out += `\\${code.toString(16)} `;
    else if (index === 0 && char === "-" && ident.length === 1)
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

const keywords = new WeakMap<object, string>();

export const knownKeywords = { has: (_keyword: string): boolean => false };

function keyword(value: unknown, context: string): string {
  const text = String(value);
  if (text === "")
    throw new TypeError(
      `Failed to ${context}: CSSKeywordValue does not support empty strings`,
    );
  return text;
}

export class CSSKeywordValue extends CSSStyleValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSKeywordValue'";
    if (args.length === 0) throw missing(context, 1, 0);
    keywords.set(this, keyword(args[0], context));
  }

  get value(): string {
    const value = keywords.get(this);
    if (value == null) throw new TypeError("Illegal invocation");
    return value;
  }

  set value(value: string) {
    keywords.set(
      this,
      keyword(value, "set the 'value' property on 'CSSKeywordValue'"),
    );
  }
}

type Member = string | CSSVariableReferenceValue;

const members = new WeakMap<object, Array<Member>>();

function member(value: unknown): Member {
  return value instanceof CSSVariableReferenceValue ? value : String(value);
}

export class CSSUnparsedValue extends CSSStyleValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSUnparsedValue'";
    if (args.length === 0) throw missing(context, 1, 0);
    const list = sequence(args[0], context).map((item) => member(item));
    const proxy = indexed(
      this,
      (self) => members.get(self) ?? [],
      listWriter("CSSUnparsedValue", members, member),
    );
    members.set(proxy, list);
    return proxy;
  }

  get length(): number {
    return members.get(this)?.length ?? 0;
  }
}

const COMMENT_PAIRS: Record<string, Array<string>> = {
  ident: ["ident", "number", "-", "("],
  dimension: ["ident", "number", "-"],
  "#": ["ident", "number", "-"],
  number: ["ident", "number", "%"],
  "-": ["ident", "number"],
  "@": ["ident", "-"],
  ".": ["number"],
  "+": ["number"],
  "/": ["*"],
};

function lastKind(text: string): string {
  if (/(?:^|[^\w\-.\P{ASCII}])[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(text))
    return "number";
  if (/(?:^|[^\w\-\P{ASCII}])-?[a-z_\P{ASCII}][\w\-\P{ASCII}]*$/iu.test(text))
    return "ident";
  return /[\w\-\P{ASCII}]$/u.test(text) ? "dimension" : text.slice(-1);
}

function firstKind(text: string): string {
  if (/^[+-]?\.?\d/.test(text)) return "number";
  return /^(?:--|-?[a-z_\\\P{ASCII}])/iu.test(text) ? "ident" : text.charAt(0);
}

function isCommentNeeded(before: string, after: string): boolean {
  return COMMENT_PAIRS[lastKind(before)]?.includes(firstKind(after)) ?? false;
}

function unparsedText(value: object): string {
  let out = "";
  const list = members.get(value) ?? [];
  for (const item of list) {
    const text = typeof item === "string" ? item : variableText(item);
    if (out !== "" && text !== "" && isCommentNeeded(out, text)) out += "/**/";
    out += text;
  }
  return out;
}

const variables = new WeakMap<
  object,
  { name: string; fallback: CSSUnparsedValue | null }
>();

function variableName(value: unknown, context: string): string {
  const name = String(value);
  if (!name.startsWith("--"))
    throw new TypeError(`Failed to ${context}: Invalid custom property name`);
  return name;
}

function variableState(value: object): {
  name: string;
  fallback: CSSUnparsedValue | null;
} {
  const state = variables.get(value);
  if (state == null) throw new TypeError("Illegal invocation");
  return state;
}

export class CSSVariableReferenceValue {
  constructor(...args: Array<unknown>) {
    const context = "construct 'CSSVariableReferenceValue'";
    if (args.length === 0) throw missing(context, 1, 0);
    const fallback = args[1] ?? null;
    if (fallback != null && !(fallback instanceof CSSUnparsedValue))
      throw new TypeError(
        `Failed to ${context}: parameter 2 is not of type 'CSSUnparsedValue'.`,
      );
    variables.set(this, { name: variableName(args[0], context), fallback });
  }

  get variable(): string {
    return variableState(this).name;
  }

  set variable(value: string) {
    variableState(this).name = variableName(
      value,
      "set the 'variable' property on 'CSSVariableReferenceValue'",
    );
  }

  get fallback(): CSSUnparsedValue | null {
    return variableState(this).fallback;
  }
}

function variableText(value: CSSVariableReferenceValue): string {
  const { fallback, variable } = value;
  return fallback == null
    ? `var(${variable})`
    : `var(${variable},${unparsedText(fallback)})`;
}

export class CSSImageValue extends CSSStyleValue {}

export function imageValue(text: string): CSSImageValue {
  const value = new CSSImageValue(TOKEN);
  texts.set(value, text);
  return value;
}

function numericParameter(
  value: unknown,
  context: string,
  index: number,
): CSSNumericValue {
  if (!(value instanceof CSSNumericValue))
    throw new TypeError(
      `Failed to ${context}: parameter ${index} is not of type 'CSSNumericValue'.`,
    );
  return value;
}

function numericSetting(value: unknown, context: string): CSSNumericValue {
  if (!(value instanceof CSSNumericValue))
    throw new TypeError(
      `Failed to ${context}: Failed to convert value to 'CSSNumericValue'.`,
    );
  return value;
}

function requireType(
  value: CSSNumericValue,
  isValid: (value: CSSNumericValue) => boolean,
  context: string,
  message: string,
): CSSNumericValue {
  if (!isValid(value)) throw new TypeError(`Failed to ${context}: ${message}`);
  return value;
}

const positions = new WeakMap<
  object,
  { x: CSSNumericValue; y: CSSNumericValue }
>();

function positionState(value: object): {
  x: CSSNumericValue;
  y: CSSNumericValue;
} {
  const state = positions.get(value);
  if (state == null) throw new TypeError("Illegal invocation");
  return state;
}

function positionPart(
  value: CSSNumericValue,
  axis: "x" | "y",
  context: string,
): CSSNumericValue {
  return requireType(
    value,
    isLengthOrPercent,
    context,
    `Must pass length or percentage to ${axis} in CSSPositionValue`,
  );
}

function setPosition(self: object, axis: "x" | "y", value: unknown): void {
  const context = `set the '${axis}' property on 'CSSPositionValue'`;
  positionState(self)[axis] = positionPart(
    numericSetting(value, context),
    axis,
    context,
  );
}

export class CSSPositionValue extends CSSStyleValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSPositionValue'";
    if (args.length < 2) throw missing(context, 2, args.length);
    const x = numericParameter(args[0], context, 1);
    const y = numericParameter(args[1], context, 2);
    positions.set(this, {
      x: positionPart(x, "x", context),
      y: positionPart(y, "y", context),
    });
  }

  get x(): CSSNumericValue {
    return positionState(this).x;
  }

  set x(value: CSSNumericValue) {
    setPosition(this, "x", value);
  }

  get y(): CSSNumericValue {
    return positionState(this).y;
  }

  set y(value: CSSNumericValue) {
    setPosition(this, "y", value);
  }
}

type Component =
  | {
      kind: "translate" | "scale";
      x: CSSNumericValue;
      y: CSSNumericValue;
      z: CSSNumericValue;
    }
  | {
      kind: "rotate";
      x: CSSNumericValue;
      y: CSSNumericValue;
      z: CSSNumericValue;
      angle: CSSNumericValue;
    }
  | { kind: "skew"; ax: CSSNumericValue; ay: CSSNumericValue }
  | { kind: "skewX"; ax: CSSNumericValue }
  | { kind: "skewY"; ay: CSSNumericValue }
  | { kind: "perspective"; length: CSSNumericValue | CSSKeywordValue }
  | { kind: "matrix"; matrix: DOMMatrix };

type ComponentState = { isPlanar: boolean; data: Component };

const components = new WeakMap<object, ComponentState>();

function componentOf(value: object): ComponentState {
  const state = components.get(value);
  if (state == null) throw new TypeError("Illegal invocation");
  return state;
}

function part(value: object, key: string): CSSNumericValue {
  const found: unknown = Reflect.get(componentOf(value).data, key);
  if (!(found instanceof CSSNumericValue))
    throw new TypeError("Illegal invocation");
  return found;
}

function setPart(value: object, key: string, next: unknown): void {
  Reflect.set(componentOf(value).data, key, next);
}

function domMatrix(values: Iterable<number>, isPlanar: boolean): DOMMatrix {
  const matrix = new DOMMatrix([...values]);
  setMatrix2D(matrix, isPlanar);
  return matrix;
}

function spaceMatrix(
  entries: Record<number, number>,
  isPlanar: boolean,
): DOMMatrix {
  const values = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const [index, value] of Object.entries(entries))
    values[Number(index)] = value;
  return domMatrix(values, isPlanar);
}

function readUnit(value: CSSNumericValue, unit: string, owner: string): number {
  try {
    return value.to(unit).value;
  } catch {
    throw new TypeError(
      `Failed to execute 'toMatrix' on '${owner}': Cannot create matrix if units are not compatible with px`,
    );
  }
}

function rotation(axis: Array<number>, theta: number): DOMMatrix {
  const size = Math.hypot(...axis);
  const [x = 0, y = 0, z = 1] = axis.map((value) =>
    size === 0 ? value : value / size,
  );
  const sc = Math.sin(theta / 2) * Math.cos(theta / 2);
  const sq = Math.sin(theta / 2) ** 2;
  return spaceMatrix(
    {
      0: 1 - 2 * (y * y + z * z) * sq,
      1: 2 * (x * y * sq + z * sc),
      2: 2 * (x * z * sq - y * sc),
      4: 2 * (x * y * sq - z * sc),
      5: 1 - 2 * (x * x + z * z) * sq,
      6: 2 * (y * z * sq + x * sc),
      8: 2 * (x * z * sq + y * sc),
      9: 2 * (y * z * sq - x * sc),
      10: 1 - 2 * (x * x + y * y) * sq,
    },
    x === 0 && y === 0,
  );
}

function componentMatrix(state: ComponentState, owner: string): DOMMatrix {
  const { data, isPlanar } = state;
  const read = (value: CSSNumericValue, unit: string): number =>
    readUnit(value, unit, owner);
  const radians = (value: CSSNumericValue): number =>
    (read(value, "deg") * Math.PI) / 180;
  switch (data.kind) {
    case "translate": {
      const z = isPlanar ? 0 : read(data.z, "px");
      return spaceMatrix(
        { 12: read(data.x, "px"), 13: read(data.y, "px"), 14: z },
        z === 0,
      );
    }
    case "scale": {
      const z = isPlanar ? 1 : read(data.z, "number");
      return spaceMatrix(
        { 0: read(data.x, "number"), 5: read(data.y, "number"), 10: z },
        z === 1,
      );
    }
    case "rotate": {
      const axis = isPlanar
        ? [0, 0, 1]
        : [data.x, data.y, data.z].map((value) => read(value, "number"));
      return rotation(axis, radians(data.angle));
    }
    case "skew":
    case "skewX":
    case "skewY": {
      const ax = data.kind === "skewY" ? 0 : Math.tan(radians(data.ax));
      const ay = data.kind === "skewX" ? 0 : Math.tan(radians(data.ay));
      return spaceMatrix({ 1: ay, 4: ax }, true);
    }
    case "perspective": {
      return spaceMatrix(
        data.length instanceof CSSNumericValue
          ? { 11: -1 / read(data.length, "px") }
          : {},
        true,
      );
    }
    case "matrix": {
      return domMatrix(data.matrix.toFloat64Array(), data.matrix.is2D);
    }
  }
}

function isFlat(state: ComponentState): boolean {
  if (state.data.kind.startsWith("skew")) return true;
  return state.data.kind !== "perspective" && state.isPlanar;
}

function listText(values: Array<CSSNumericValue | CSSKeywordValue>): string {
  return values.map((value) => value.toString()).join(", ");
}

function componentText(state: ComponentState): string {
  const { data } = state;
  const isPlanar = isFlat(state);
  switch (data.kind) {
    case "translate":
    case "scale": {
      return isPlanar
        ? `${data.kind}(${listText([data.x, data.y])})`
        : `${data.kind}3d(${listText([data.x, data.y, data.z])})`;
    }
    case "rotate": {
      return isPlanar
        ? `rotate(${listText([data.angle])})`
        : `rotate3d(${listText([data.x, data.y, data.z, data.angle])})`;
    }
    case "skew": {
      const isSingle = data.ay instanceof CSSUnitValue && data.ay.value === 0;
      return `skew(${listText(isSingle ? [data.ax] : [data.ax, data.ay])})`;
    }
    case "skewX": {
      return `skewX(${listText([data.ax])})`;
    }
    case "skewY": {
      return `skewY(${listText([data.ay])})`;
    }
    case "perspective": {
      const text = listText([data.length]);
      const isNegative =
        data.length instanceof CSSUnitValue && data.length.value < 0;
      return `perspective(${isNegative ? `calc(${text})` : text})`;
    }
    case "matrix": {
      const values = [...data.matrix.toFloat64Array()];
      const picked = isPlanar
        ? [0, 1, 4, 5, 12, 13].map((index) => values[index] ?? 0)
        : values;
      return `${isPlanar ? "matrix" : "matrix3d"}(${picked.map((value) => formatNumber(value)).join(", ")})`;
    }
  }
}

export class CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    if (args[0] !== TOKEN) throw illegal(new.target.name);
  }

  get is2D(): boolean {
    return isFlat(componentOf(this));
  }

  set is2D(value: unknown) {
    componentOf(this).isPlanar = Boolean(value);
  }

  toMatrix(): DOMMatrix {
    return componentMatrix(componentOf(this), "CSSTransformComponent");
  }

  toString(): string {
    return componentText(componentOf(this));
  }
}

function isLength(value: CSSNumericValue): boolean {
  return baseOf(value) === "length";
}

function isAngle(value: CSSNumericValue): boolean {
  return baseOf(value) === "angle";
}

function numberish(
  value: unknown,
  context: string,
  message: string,
): CSSNumericValue {
  return requireType(
    rectify(value, context),
    (numeric) => baseOf(numeric) === "number",
    context,
    message,
  );
}

function setTranslate(
  self: object,
  axis: "x" | "y" | "z",
  value: unknown,
): void {
  const context = `set the '${axis}' property on 'CSSTranslate'`;
  const upper = axis.toUpperCase();
  setPart(
    self,
    axis,
    axis === "z"
      ? requireType(
          numericSetting(value, context),
          isLength,
          context,
          `Must pass length to ${upper} of CSSTranslate`,
        )
      : requireType(
          numericSetting(value, context),
          isLengthOrPercent,
          context,
          `Must pass length or percentage to ${upper} of CSSTranslate`,
        ),
  );
}

export class CSSTranslate extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSTranslate'";
    if (args.length < 2) throw missing(context, 2, args.length);
    const x = numericParameter(args[0], context, 1);
    const y = numericParameter(args[1], context, 2);
    const z =
      args[2] === undefined ? null : numericParameter(args[2], context, 3);
    const isValid =
      isLengthOrPercent(x) &&
      isLengthOrPercent(y) &&
      (z == null || isLength(z));
    if (!isValid)
      throw new TypeError(
        `Failed to ${context}: Must pass length or percentage to ${z == null ? "X and Y" : "X, Y and Z"} of CSSTranslate`,
      );
    components.set(this, {
      isPlanar: z == null,
      data: { kind: "translate", x, y, z: z ?? new CSSUnitValue(0, "px") },
    });
  }

  get x(): CSSNumericValue {
    return part(this, "x");
  }

  set x(value: CSSNumericValue) {
    setTranslate(this, "x", value);
  }

  get y(): CSSNumericValue {
    return part(this, "y");
  }

  set y(value: CSSNumericValue) {
    setTranslate(this, "y", value);
  }

  get z(): CSSNumericValue {
    return part(this, "z");
  }

  set z(value: CSSNumericValue) {
    setTranslate(this, "z", value);
  }
}

type CSSNumberish = number | CSSNumericValue;

function setNumber(
  self: object,
  owner: string,
  axis: string,
  value: unknown,
): void {
  const context = `set the '${axis}' property on '${owner}'`;
  setPart(self, axis, numberish(value, context, "Must specify a number unit"));
}

function setAngle(
  self: object,
  owner: string,
  axis: string,
  value: unknown,
  message: string,
): void {
  const context = `set the '${axis}' property on '${owner}'`;
  setPart(
    self,
    axis,
    requireType(numericSetting(value, context), isAngle, context, message),
  );
}

export class CSSRotate extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSRotate'";
    if (args.length === 0) throw missing(context, 1, 0);
    if (args.length === 2 || args.length === 3)
      throw new TypeError(`Failed to ${context}: Overload resolution failed.`);
    const isPlanar = args.length === 1;
    const [x, y, z] = isPlanar
      ? [0, 0, 1].map((value) => new CSSUnitValue(value, "number"))
      : args
          .slice(0, 3)
          .map((value) =>
            numberish(value, context, "Must specify an number unit"),
          );
    const angle = requireType(
      numericParameter(args[isPlanar ? 0 : 3], context, isPlanar ? 1 : 4),
      isAngle,
      context,
      "Must pass an angle to CSSRotate",
    );
    if (x == null || y == null || z == null) throw missing(context, 1, 0);
    components.set(this, {
      isPlanar,
      data: { kind: "rotate", x, y, z, angle },
    });
  }

  get angle(): CSSNumericValue {
    return part(this, "angle");
  }

  set angle(value: CSSNumericValue) {
    setAngle(
      this,
      "CSSRotate",
      "angle",
      value,
      "Must pass an angle to CSSRotate",
    );
  }

  get x(): CSSNumericValue {
    return part(this, "x");
  }

  set x(value: CSSNumberish) {
    setNumber(this, "CSSRotate", "x", value);
  }

  get y(): CSSNumericValue {
    return part(this, "y");
  }

  set y(value: CSSNumberish) {
    setNumber(this, "CSSRotate", "y", value);
  }

  get z(): CSSNumericValue {
    return part(this, "z");
  }

  set z(value: CSSNumberish) {
    setNumber(this, "CSSRotate", "z", value);
  }
}

export class CSSScale extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSScale'";
    if (args.length < 2) throw missing(context, 2, args.length);
    const isPlanar = args[2] === undefined;
    const [x, y, z] = [args[0], args[1], isPlanar ? 1 : args[2]].map((value) =>
      numberish(value, context, "Must specify an number unit"),
    );
    if (x == null || y == null || z == null) throw missing(context, 2, 0);
    components.set(this, { isPlanar, data: { kind: "scale", x, y, z } });
  }

  get x(): CSSNumericValue {
    return part(this, "x");
  }

  set x(value: CSSNumberish) {
    setNumber(this, "CSSScale", "x", value);
  }

  get y(): CSSNumericValue {
    return part(this, "y");
  }

  set y(value: CSSNumberish) {
    setNumber(this, "CSSScale", "y", value);
  }

  get z(): CSSNumericValue {
    return part(this, "z");
  }

  set z(value: CSSNumberish) {
    setNumber(this, "CSSScale", "z", value);
  }
}

function skewAngle(
  owner: string,
  value: unknown,
  context: string,
  index: number,
): CSSNumericValue {
  return requireType(
    numericParameter(value, context, index),
    isAngle,
    context,
    `${owner} does not support non-angles`,
  );
}

export class CSSSkew extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSSkew'";
    if (args.length < 2) throw missing(context, 2, args.length);
    components.set(this, {
      isPlanar: true,
      data: {
        kind: "skew",
        ax: skewAngle("CSSSkew", args[0], context, 1),
        ay: skewAngle("CSSSkew", args[1], context, 2),
      },
    });
  }

  get ax(): CSSNumericValue {
    return part(this, "ax");
  }

  set ax(value: CSSNumericValue) {
    setAngle(this, "CSSSkew", "ax", value, "Must specify an angle unit");
  }

  get ay(): CSSNumericValue {
    return part(this, "ay");
  }

  set ay(value: CSSNumericValue) {
    setAngle(this, "CSSSkew", "ay", value, "Must specify an angle unit");
  }
}

export class CSSSkewX extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSSkewX'";
    if (args.length === 0) throw missing(context, 1, 0);
    components.set(this, {
      isPlanar: true,
      data: { kind: "skewX", ax: skewAngle("CSSSkewX", args[0], context, 1) },
    });
  }

  get ax(): CSSNumericValue {
    return part(this, "ax");
  }

  set ax(value: CSSNumericValue) {
    setAngle(this, "CSSSkewX", "ax", value, "Must specify an angle unit");
  }
}

export class CSSSkewY extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSSkewY'";
    if (args.length === 0) throw missing(context, 1, 0);
    components.set(this, {
      isPlanar: true,
      data: { kind: "skewY", ay: skewAngle("CSSSkewY", args[0], context, 1) },
    });
  }

  get ay(): CSSNumericValue {
    return part(this, "ay");
  }

  set ay(value: CSSNumericValue) {
    setAngle(this, "CSSSkewY", "ay", value, "Must specify an angle unit");
  }
}

function perspectiveLength(
  value: unknown,
  context: string,
): CSSNumericValue | CSSKeywordValue {
  const fail = new TypeError(
    `Failed to ${context}: Must pass length or none to CSSPerspective`,
  );
  if (value instanceof CSSNumericValue) {
    if (!isLength(value)) throw fail;
    return value;
  }
  const word =
    value instanceof CSSKeywordValue
      ? value
      : new CSSKeywordValue(String(value));
  if (word.value.toLowerCase() !== "none") throw fail;
  return word;
}

export class CSSPerspective extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSPerspective'";
    if (args.length === 0) throw missing(context, 1, 0);
    components.set(this, {
      isPlanar: false,
      data: {
        kind: "perspective",
        length: perspectiveLength(args[0], context),
      },
    });
  }

  get length(): CSSNumericValue | CSSKeywordValue {
    const { data } = componentOf(this);
    if (data.kind !== "perspective") throw new TypeError("Illegal invocation");
    return data.length;
  }

  set length(value: CSSNumericValue | CSSKeywordValue) {
    setPart(
      this,
      "length",
      perspectiveLength(value, "set the 'length' property on 'CSSPerspective'"),
    );
  }
}

function matrixCopy(
  value: unknown,
  context: string,
  isSetting: boolean,
): DOMMatrix {
  if (!(value instanceof DOMMatrixReadOnly))
    throw new TypeError(
      isSetting
        ? `Failed to ${context}: Failed to convert value to 'DOMMatrix'.`
        : `Failed to ${context}: parameter 1 is not of type 'DOMMatrixReadOnly'.`,
    );
  return domMatrix(value.toFloat64Array(), value.is2D);
}

export class CSSMatrixComponent extends CSSTransformComponent {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSMatrixComponent'";
    if (args.length === 0) throw missing(context, 1, 0);
    const [source, options] = args as [
      unknown,
      { is2D?: unknown } | null | undefined,
    ];
    const matrix = matrixCopy(source, context, false);
    const isPlanar =
      options?.is2D === undefined
        ? source instanceof DOMMatrixReadOnly && source.is2D
        : Boolean(options.is2D);
    components.set(this, { isPlanar, data: { kind: "matrix", matrix } });
  }

  get matrix(): DOMMatrix {
    const { data } = componentOf(this);
    if (data.kind !== "matrix") throw new TypeError("Illegal invocation");
    return data.matrix;
  }

  set matrix(value: DOMMatrix) {
    setPart(
      this,
      "matrix",
      matrixCopy(
        value,
        "set the 'matrix' property on 'CSSMatrixComponent'",
        true,
      ),
    );
  }
}

const transforms = new WeakMap<object, Array<CSSTransformComponent>>();

function transformComponent(
  value: unknown,
  context: string,
  message: string,
): CSSTransformComponent {
  if (!(value instanceof CSSTransformComponent))
    throw new TypeError(`Failed to ${context}: ${message}`);
  return value;
}

export class CSSTransformValue extends CSSStyleValue {
  constructor(...args: Array<unknown>) {
    super(TOKEN);
    const context = "construct 'CSSTransformValue'";
    if (args.length === 0) throw missing(context, 1, 0);
    const list = sequence(args[0], context).map((value) =>
      transformComponent(
        value,
        context,
        "Failed to convert value to 'CSSTransformComponent'.",
      ),
    );
    if (list.length === 0)
      throw new TypeError(
        `Failed to ${context}: CSSTransformValue must have at least one component`,
      );
    const proxy = indexed(
      this,
      (self) => transforms.get(self) ?? [],
      listWriter("CSSTransformValue", transforms, (value, where) =>
        transformComponent(
          value,
          where,
          "parameter 2 is not of type 'CSSTransformComponent'.",
        ),
      ),
    );
    transforms.set(proxy, list);
    return proxy;
  }

  get length(): number {
    return transforms.get(this)?.length ?? 0;
  }

  get is2D(): boolean {
    return (transforms.get(this) ?? []).every((item) => item.is2D);
  }

  toMatrix(): DOMMatrix {
    let result = new DOMMatrix();
    const list = transforms.get(this) ?? [];
    for (const item of list)
      result = result.multiply(
        componentMatrix(componentOf(item), "CSSTransformValue"),
      );
    return result;
  }
}

type Expression =
  | { kind: "literal"; value: number; unit: string }
  | { kind: "sum"; terms: Array<Expression> }
  | { kind: "product"; factors: Array<Expression>; divisors: Array<Expression> }
  | { kind: "min" | "max" | "clamp"; args: Array<Expression> };

const MINUS_ONE: Expression = { kind: "literal", value: -1, unit: "number" };

function negated(expression: Expression): Expression {
  switch (expression.kind) {
    case "literal": {
      return { ...expression, value: -expression.value };
    }
    case "sum": {
      return {
        kind: "sum",
        terms: expression.terms.map((term) => negated(term)),
      };
    }
    case "product": {
      const index = expression.factors.findIndex(
        (item) => item.kind === "literal" && item.unit === "number",
      );
      const found = expression.factors[index];
      const factors =
        found == null
          ? [MINUS_ONE, ...expression.factors]
          : expression.factors.with(index, negated(found));
      return { ...expression, factors };
    }
    default: {
      return {
        kind: "product",
        factors: [MINUS_ONE, expression],
        divisors: [],
      };
    }
  }
}

function unwrapInverts(value: CSSNumericValue): CSSNumericValue {
  let current = value;
  for (;;) {
    const inner =
      mathOf(current)?.op === "invert" ? mathOf(current)?.items[0] : null;
    const twice =
      mathOf(inner)?.op === "invert" ? mathOf(inner)?.items[0] : null;
    if (twice == null) return current;
    current = twice;
  }
}

function normalizeProduct(items: Array<CSSNumericValue>): Expression {
  const factors: Array<Expression> = [];
  const divisors: Array<Expression> = [];
  for (const item of items) {
    const inner = mathOf(item);
    const child = inner?.op === "invert" ? inner.items[0] : null;
    const divisor = child == null ? null : normalize(child);
    if (divisor == null) factors.push(normalize(item));
    else if (divisor.kind === "literal" && divisor.unit === "number")
      factors.push({ ...divisor, value: 1 / divisor.value });
    else divisors.push(divisor);
  }
  return { kind: "product", factors, divisors };
}

function normalizeExtreme(
  kind: "min" | "max" | "clamp",
  items: Array<CSSNumericValue>,
): Expression {
  const args = items.map((item) => normalize(item));
  const literals = args.filter(
    (arg): arg is Extract<Expression, { kind: "literal" }> =>
      arg.kind === "literal",
  );
  const [first] = literals;
  if (
    first == null ||
    literals.length !== args.length ||
    !RESOLVABLE.has(first.unit) ||
    literals.some((literal) => literal.unit !== first.unit)
  )
    return { kind, args };
  return {
    kind: "literal",
    value: pick(
      kind,
      literals.map((literal) => literal.value),
    ),
    unit: first.unit,
  };
}

function normalize(input: CSSNumericValue): Expression {
  const value = unwrapInverts(input);
  if (value instanceof CSSUnitValue) {
    const literal = canonicalLiteral(value.value, value.unit);
    return {
      kind: "literal",
      ...(literal ?? { value: value.value, unit: value.unit }),
    };
  }
  const node = mathOf(value);
  const items = node?.items ?? [];
  switch (node?.op) {
    case "negate": {
      return negated(normalize(items[0] ?? value));
    }
    case "invert": {
      return {
        kind: "product",
        factors: [{ kind: "literal", value: 1, unit: "number" }],
        divisors: items.map((item) => normalize(item)),
      };
    }
    case "sum": {
      return {
        kind: "sum",
        terms: items.flatMap((item) => {
          const term = normalize(item);
          return term.kind === "sum" ? term.terms : [term];
        }),
      };
    }
    case "product": {
      return normalizeProduct(items);
    }
    default: {
      return normalizeExtreme(
        node?.op === "min" || node?.op === "max" ? node.op : "clamp",
        items,
      );
    }
  }
}

function sortKey(expression: Expression): string {
  if (expression.kind !== "literal") return "3";
  if (expression.unit === "number") return "0";
  return expression.unit === "percent" ? "1" : `2${expression.unit}`;
}

function nested(expression: Expression): string {
  const text = expressionText(expression);
  return expression.kind === "sum" || expression.kind === "product"
    ? `(${text})`
    : text;
}

function sumText(terms: Array<Expression>): string {
  let out = "";
  const sorted = terms.toSorted((a, b) => sortKey(a).localeCompare(sortKey(b)));
  for (const term of sorted) {
    const isNegative = term.kind === "literal" && term.value < 0;
    if (out === "") out = nested(term);
    else if (isNegative) out += ` - ${nested(negated(term))}`;
    else out += ` + ${nested(term)}`;
  }
  return out;
}

function productText(
  factors: Array<Expression>,
  divisors: Array<Expression>,
): string {
  const ordered = [
    ...factors.filter((item) => sortKey(item) === "0"),
    ...factors.filter((item) => sortKey(item) !== "0"),
  ];
  const top = ordered.map((item) => nested(item)).join(" * ");
  if (divisors.length === 0) return top;
  const head = ordered.length > 1 ? `(${top})` : top;
  return [head, ...divisors.map((item) => nested(item))].join(" / ");
}

function expressionText(expression: Expression): string {
  switch (expression.kind) {
    case "literal": {
      return unitText(expression.value, expression.unit);
    }
    case "sum": {
      return sumText(expression.terms);
    }
    case "product": {
      return productText(expression.factors, expression.divisors);
    }
    default: {
      return `${expression.kind}(${expression.args.map((arg) => expressionText(arg)).join(", ")})`;
    }
  }
}

export function cssomText(value: CSSNumericValue): string {
  const expression = normalize(value);
  const text = expressionText(expression);
  return ["min", "max", "clamp"].includes(expression.kind)
    ? text
    : `calc(${text})`;
}

function styleText(value: object): string {
  const text = texts.get(value);
  if (text != null) return text;
  if (value instanceof CSSUnitValue) {
    const { value: number, unit } = unitState(value);
    return unitText(number, unit);
  }
  if (value instanceof CSSMathValue) return serializeMath(value, false, false);
  if (value instanceof CSSKeywordValue) {
    const lower = value.value.toLowerCase();
    return knownKeywords.has(lower) ? lower : escapeIdent(value.value);
  }
  if (value instanceof CSSUnparsedValue) return unparsedText(value);
  if (value instanceof CSSPositionValue)
    return [value.x, value.y]
      .map((part) =>
        part instanceof CSSMathValue ? cssomText(part) : part.toString(),
      )
      .join(" ");
  if (value instanceof CSSTransformValue)
    return (transforms.get(value) ?? [])
      .map((item) => item.toString())
      .join(" ");
  return "";
}

export type Token =
  | { type: "space" | "comma" }
  | { type: "number"; value: number; unit: string; raw: string }
  | { type: "ident" | "url" | "string" | "hash" | "delim"; value: string }
  | { type: "function"; name: string; args: Array<Token> }
  | { type: "block"; open: string; args: Array<Token> };

const IDENT =
  /^(?:--|-?(?:[a-z_\P{ASCII}]|\\[^\n]))(?:[\w\-\P{ASCII}]|\\[^\n])*/iu;

export const CLOSE: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

type Read = [Token, number] | null;

function readSpace(rest: string): Read {
  const space = /^\s+/.exec(rest)?.[0];
  return space == null ? null : [{ type: "space" }, space.length];
}

function readString(rest: string): Read {
  const quote = rest.charAt(0);
  if (quote !== '"' && quote !== "'") return null;
  const match = new RegExp(
    String.raw`^${quote}((?:[^${quote}\\\n]|\\.)*)${quote}?`,
  ).exec(rest);
  const value = (match?.[1] ?? "").replaceAll(/\\(.)/g, "$1");
  return [{ type: "string", value }, match?.[0].length ?? 1];
}

function readNumber(rest: string): Read {
  const number = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/i.exec(rest)?.[0];
  if (number == null) return null;
  const after = rest.slice(number.length);
  const unit = after.startsWith("%") ? "%" : (IDENT.exec(after)?.[0] ?? "");
  const names: Record<string, string> = { "": "number", "%": "percent" };
  return [
    {
      type: "number",
      value: Number(number),
      raw: number + unit,
      unit: names[unit] ?? unit.toLowerCase(),
    },
    number.length + unit.length,
  ];
}

function readHash(rest: string): Read {
  const name = /^#[\w\-\P{ASCII}]+/u.exec(rest)?.[0];
  return name == null
    ? null
    : [{ type: "hash", value: name.slice(1) }, name.length];
}

function readUrl(
  text: string,
  start: number,
): { value: string; end: number } | null {
  const close = text.indexOf(")", start);
  const value = close === -1 ? "" : text.slice(start, close).trim();
  return close === -1 || /["'()\s]/.test(value)
    ? null
    : { value, end: close + 1 };
}

function readName(
  text: string,
  cursor: { index: number },
  ident: string,
): Token | null {
  cursor.index += ident.length;
  if (text.charAt(cursor.index) !== "(") return { type: "ident", value: ident };
  cursor.index += 1;
  const url =
    ident.toLowerCase() === "url" ? readUrl(text, cursor.index) : null;
  if (url != null) {
    cursor.index = url.end;
    return { type: "url", value: url.value };
  }
  const args = scan(text, cursor, ")");
  return args == null ? null : { type: "function", name: ident, args };
}

function readToken(
  text: string,
  cursor: { index: number },
): Token | "skip" | null {
  const rest = text.slice(cursor.index);
  if (rest.startsWith("/*")) {
    const end = text.indexOf("*/", cursor.index + 2);
    cursor.index = end === -1 ? text.length : end + 2;
    return "skip";
  }
  for (const reader of [readSpace, readString, readNumber, readHash]) {
    const found = reader(rest);
    if (found != null) {
      cursor.index += found[1];
      return found[0];
    }
  }
  const ident = IDENT.exec(rest)?.[0];
  if (ident != null) return readName(text, cursor, ident);
  const char = rest.charAt(0);
  cursor.index += 1;
  const close = CLOSE[char];
  if (close == null)
    return char === "," ? { type: "comma" } : { type: "delim", value: char };
  const args = scan(text, cursor, close);
  return args == null ? null : { type: "block", open: char, args };
}

function scan(
  text: string,
  cursor: { index: number },
  close: string,
): Array<Token> | null {
  const out: Array<Token> = [];
  while (cursor.index < text.length) {
    const char = text.charAt(cursor.index);
    if (char === close) {
      cursor.index += 1;
      return out;
    }
    if (")]}".includes(char)) return null;
    const token = readToken(text, cursor);
    if (token == null) return null;
    const isRepeatedSpace =
      token !== "skip" &&
      token.type === "space" &&
      out.at(-1)?.type === "space";
    if (token !== "skip" && !isRepeatedSpace) out.push(token);
  }
  return out;
}

export function tokenize(text: string): Array<Token> | null {
  return scan(text, { index: 0 }, "");
}

export function significant(tokens: Array<Token>): Array<Token> {
  return tokens.filter((token) => token.type !== "space");
}

type Literal = { value: number; unit: string };
type Term =
  | { literal: Literal }
  | { node: CSSNumericValue; isNegative: boolean };
type Factor = { terms: Array<Term>; isInverted: boolean };

export function canonicalLiteral(value: number, unit: string): Literal | null {
  const category = categoryOf(unit);
  if (category == null) return null;
  const canonical = CANONICAL_UNIT[category];
  const scale = CANONICAL[unit];
  return canonical == null || scale == null
    ? { value, unit }
    : { value: value * scale, unit: canonical };
}

function negateTerms(terms: Array<Term>): Array<Term> {
  return terms.map((term) =>
    "literal" in term
      ? { literal: { ...term.literal, value: -term.literal.value } }
      : { ...term, isNegative: !term.isNegative },
  );
}

function termValue(term: Term, isFirst: boolean): CSSNumericValue {
  if (!("literal" in term))
    return term.isNegative ? negate(term.node) : term.node;
  const { value, unit } = term.literal;
  const isNegative = value < 0 || Object.is(value, -0);
  return !isFirst && isNegative
    ? math("negate", [new CSSUnitValue(-value, unit)])
    : new CSSUnitValue(value, unit);
}

function typedTerms(terms: Array<Term>): CSSNumericValue | null {
  const [first, extra] = terms;
  if (first == null) return null;
  if (extra == null) return termValue(first, true);
  return makeMath(
    "sum",
    terms.map((term, index) => termValue(term, index === 0)),
  );
}

function nodeTerm(node: CSSNumericValue | null): Array<Term> | null {
  return node == null ? null : [{ node, isNegative: false }];
}

function combineTerms(terms: Array<Term>): Array<Term> {
  const out: Array<Term> = [];
  for (const term of terms) {
    if (!("literal" in term)) {
      out.push(term);
      continue;
    }
    const same = out.find(
      (entry): entry is { literal: Literal } =>
        "literal" in entry && entry.literal.unit === term.literal.unit,
    );
    if (same == null) out.push({ literal: { ...term.literal } });
    else same.literal.value += term.literal.value;
  }
  return out;
}

function onlyLiteral(terms: Array<Term> | null): Literal | null {
  const [first, extra] = terms ?? [];
  return first != null && extra == null && "literal" in first
    ? first.literal
    : null;
}

function readFactors(tokens: Array<Token>): Array<Factor> | null {
  if (tokens.length % 2 === 0) return null;
  const factors: Array<Factor> = [];
  for (let index = 0; index < tokens.length; index += 2) {
    const operator = tokens[index - 1];
    const token = tokens[index];
    const terms = token == null ? null : valueTerms(token);
    const isOperator =
      operator == null ||
      (operator.type === "delim" && ["*", "/"].includes(operator.value));
    if (terms == null || !isOperator) return null;
    factors.push({
      terms,
      isInverted: operator?.type === "delim" && operator.value === "/",
    });
  }
  return factors;
}

function splitScale(
  factors: Array<Factor>,
): { scale: number; others: Array<Factor> } | null {
  let scale = 1;
  const others: Array<Factor> = [];
  for (const factor of factors) {
    const literal = onlyLiteral(factor.terms);
    if (literal?.unit !== "number") others.push(factor);
    else if (factor.isInverted && literal.value === 0) return null;
    else scale *= factor.isInverted ? 1 / literal.value : literal.value;
  }
  return { scale, others };
}

function scaledTerms(terms: Array<Term>, scale: number): Array<Term> | null {
  if (terms.every((term) => "literal" in term))
    return terms.map((term) =>
      "literal" in term
        ? { literal: { ...term.literal, value: term.literal.value * scale } }
        : term,
    );
  return scale === 1 ? terms : null;
}

function productTerms(tokens: Array<Token>): Array<Term> | null {
  const factors = readFactors(tokens);
  const split = factors == null ? null : splitScale(factors);
  if (split == null) return null;
  const { scale, others } = split;
  const [only, extra] = others;
  if (only == null) return [{ literal: { value: scale, unit: "number" } }];
  const simple =
    extra == null && !only.isInverted ? scaledTerms(only.terms, scale) : null;
  if (simple != null) return simple;
  const items: Array<CSSNumericValue> = [];
  for (const factor of others) {
    const node = typedTerms(factor.terms);
    if (node == null) return null;
    items.push(factor.isInverted ? invert(node, "") : node);
  }
  if (scale !== 1) items.push(new CSSUnitValue(scale, "number"));
  return nodeTerm(makeMath("product", items));
}

function sumTerms(tokens: Array<Token>): Array<Term> | null {
  const list = significant(tokens);
  const out: Array<Term> = [];
  let start = 0;
  let isNegative = false;
  for (let index = 0; index <= list.length; index += 1) {
    const token = list[index];
    const isOperator =
      token?.type === "delim" &&
      ["+", "-"].includes(token.value) &&
      index > start;
    if (token != null && !isOperator) continue;
    const terms = productTerms(list.slice(start, index));
    if (terms == null) return null;
    out.push(...(isNegative ? negateTerms(terms) : terms));
    isNegative = token?.type === "delim" && token.value === "-";
    start = index + 1;
  }
  return combineTerms(out);
}

export function splitArgs(tokens: Array<Token>): Array<Array<Token>> {
  const out: Array<Array<Token>> = [[]];
  for (const token of tokens)
    if (token.type === "comma") out.push([]);
    else out.at(-1)?.push(token);
  return out;
}

function resolvedExtreme(
  name: string,
  parts: Array<Array<Term>>,
): Array<Term> | null {
  const literals = parts.map((terms) => onlyLiteral(terms));
  const [first] = literals;
  if (
    first == null ||
    !RESOLVABLE.has(first.unit) ||
    literals.some((literal) => literal?.unit !== first.unit)
  )
    return null;
  const value = pick(
    name,
    literals.map((literal) => literal?.value ?? 0),
  );
  return [{ literal: { value, unit: first.unit } }];
}

function functionTerms(raw: string, args: Array<Token>): Array<Term> | null {
  const name = raw.toLowerCase();
  if (name === "calc" || name === "-webkit-calc") return sumTerms(args);
  if (name !== "min" && name !== "max" && name !== "clamp") return null;
  const parts: Array<Array<Term>> = [];
  for (const arg of splitArgs(args)) {
    const terms = sumTerms(arg);
    if (terms == null || terms.length === 0) return null;
    parts.push(terms);
  }
  if (name === "clamp" && parts.length !== 3) return null;
  const [only, extra] = parts;
  if (only != null && extra == null) return only;
  const resolved = resolvedExtreme(name, parts);
  if (resolved != null) return resolved;
  const items: Array<CSSNumericValue> = [];
  for (const terms of parts) {
    const node = typedTerms(terms);
    if (node == null) return null;
    items.push(node);
  }
  return nodeTerm(makeMath(name, items));
}

const CONSTANTS: Record<string, number> = {
  e: Math.E,
  pi: Math.PI,
  infinity: Infinity,
  "-infinity": -Infinity,
};

function valueTerms(token: Token): Array<Term> | null {
  switch (token.type) {
    case "number": {
      const literal = canonicalLiteral(token.value, token.unit);
      return literal == null ? null : [{ literal }];
    }
    case "block": {
      return sumTerms(token.args);
    }
    case "function": {
      return functionTerms(token.name, token.args);
    }
    case "ident": {
      const value = CONSTANTS[token.value.toLowerCase()];
      return value == null ? null : [{ literal: { value, unit: "number" } }];
    }
    default: {
      return null;
    }
  }
}

export function parseMath(token: Token): CSSNumericValue | null {
  if (token.type !== "function") return null;
  const terms = functionTerms(token.name, token.args);
  return terms == null ? null : typedTerms(terms);
}

export function parseNumeric(text: string): CSSNumericValue | null {
  const tokens = tokenize(text);
  const [token, extra] = significant(tokens ?? []);
  if (token == null || extra != null) return null;
  if (token.type === "number")
    return categoryOf(token.unit) == null
      ? null
      : new CSSUnitValue(token.value, token.unit);
  const value = parseMath(token);
  if (value == null || token.type !== "function") return null;
  const name = token.name.toLowerCase();
  const isCalc = name === "calc" || name === "-webkit-calc";
  return isCalc && mathOf(value)?.op !== "sum" ? math("sum", [value]) : value;
}

for (const type of [CSSNumericArray, CSSUnparsedValue, CSSTransformValue])
  iterable(type);

for (const [type, name, length, lengths] of [
  [CSSStyleValue, "CSSStyleValue", 0, {}],
  [CSSNumericValue, "CSSNumericValue", 0, { to: 1, parse: 1 }],
  [CSSUnitValue, "CSSUnitValue", 2, {}],
  [CSSNumericArray, "CSSNumericArray", 0, {}],
  [CSSMathValue, "CSSMathValue", 0, {}],
  [CSSMathSum, "CSSMathSum", 0, {}],
  [CSSMathProduct, "CSSMathProduct", 0, {}],
  [CSSMathNegate, "CSSMathNegate", 1, {}],
  [CSSMathInvert, "CSSMathInvert", 1, {}],
  [CSSMathMin, "CSSMathMin", 0, {}],
  [CSSMathMax, "CSSMathMax", 0, {}],
  [CSSMathClamp, "CSSMathClamp", 3, {}],
  [CSSKeywordValue, "CSSKeywordValue", 1, {}],
  [CSSUnparsedValue, "CSSUnparsedValue", 1, {}],
  [CSSVariableReferenceValue, "CSSVariableReferenceValue", 1, {}],
  [CSSImageValue, "CSSImageValue", 0, {}],
  [CSSPositionValue, "CSSPositionValue", 2, {}],
  [CSSTransformComponent, "CSSTransformComponent", 0, {}],
  [CSSTranslate, "CSSTranslate", 2, {}],
  [CSSRotate, "CSSRotate", 1, {}],
  [CSSScale, "CSSScale", 2, {}],
  [CSSSkew, "CSSSkew", 2, {}],
  [CSSSkewX, "CSSSkewX", 1, {}],
  [CSSSkewY, "CSSSkewY", 1, {}],
  [CSSPerspective, "CSSPerspective", 1, {}],
  [CSSMatrixComponent, "CSSMatrixComponent", 1, {}],
  [CSSTransformValue, "CSSTransformValue", 1, {}],
] as const)
  webIdl(type, name, length, lengths);

export const typedOmGlobals: Record<string, unknown> = {
  CSSNumericArray,
  CSSMathValue,
  CSSMathSum,
  CSSMathProduct,
  CSSMathNegate,
  CSSMathInvert,
  CSSMathMin,
  CSSMathMax,
  CSSMathClamp,
  CSSKeywordValue,
  CSSUnparsedValue,
  CSSVariableReferenceValue,
  CSSImageValue,
  CSSPositionValue,
  CSSTransformComponent,
  CSSTranslate,
  CSSRotate,
  CSSScale,
  CSSSkew,
  CSSSkewX,
  CSSSkewY,
  CSSPerspective,
  CSSMatrixComponent,
  CSSTransformValue,
};

export function percent(value: number): CSSUnitValue {
  return new CSSUnitValue(value, "percent");
}

export function cssNamespace(
  isSupported: (name: string, value?: string) => boolean,
): Record<string, unknown> {
  const namespace: Record<string, unknown> = {
    escape: escapeIdent,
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
      if (unit !== "percent")
        namespace[SPELLING[unit] ?? unit] = (value: number) =>
          new CSSUnitValue(value, unit);
  return namespace;
}
