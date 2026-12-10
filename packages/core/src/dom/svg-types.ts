import type { SNElement } from "#renderer";
import { DOMException } from "#web/events";
import { executing, missingArguments, reading, setting } from "#web/idb-errors";

const TOKEN = Symbol("svg");

export type Mode = "x" | "y" | "other";
export type Matrix = [number, number, number, number, number, number];

export interface Owner {
  sync: () => void;
  commit: () => void;
  readonly element: SNElement | null;
  readonly mode: Mode;
}

export const environment: {
  resolve: (element: SNElement, unit: string, mode: Mode) => number | null;
} = { resolve: () => null };

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`, "i");
const SEPARATOR = /^[\t\n\f\r ]*,?[\t\n\f\r ]*/;
const SPACE = /[\t\n\f\r ]/;

function strip(text: string): string {
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

export function format(value: number): string {
  const number = Math.fround(value);
  const [mantissa = "", power = "0"] = number.toExponential(5).split("e", 2);
  const exponent = Number(power);
  if (exponent >= -4 && exponent < 6)
    return strip(number.toFixed(5 - exponent));
  const digits = String(Math.abs(exponent)).padStart(2, "0");
  return `${strip(mantissa)}e${exponent < 0 ? "-" : "+"}${digits}`;
}

export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  return NUMBER_ONLY.test(trimmed) ? Number(trimmed) : null;
}

export function numbers(text: string): Array<number> | null {
  const out: Array<number> = [];
  const pattern = new RegExp(`^${NUMBER}`, "i");
  let rest = text.trim();
  while (rest !== "") {
    const match = pattern.exec(rest);
    if (match == null) return null;
    out.push(Number(match[0]));
    rest = rest.slice(match[0].length);
    const separator = SEPARATOR.exec(rest)?.[0] ?? "";
    rest = rest.slice(separator.length);
    if (rest === "" && separator.includes(",")) return null;
  }
  return out;
}

function illegal(name: string): TypeError {
  return new TypeError(`Failed to construct '${name}': Illegal constructor`);
}

function readOnlyError(context: string): DOMException {
  return new DOMException(
    `${context}This object is read-only.`,
    "NoModificationAllowedError",
  );
}

export function float(value: unknown, context: string): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(`${context}The provided float value is non-finite.`);
  return Math.fround(number);
}

function double(value: unknown, context: string): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(`${context}The provided double value is non-finite.`);
  return number;
}

export function required(
  context: string,
  count: number,
  present: number,
): void {
  if (present < count) throw missingArguments(context, count, present);
}

export function indexError(
  context: string,
  index: number,
  bound: number,
  name = "index",
): DOMException {
  return new DOMException(
    `${context}The ${name} provided (${index}) is greater than ${index === bound ? "or equal to " : ""}the maximum bound (${bound}).`,
    "IndexSizeError",
  );
}

function expose(
  type: { prototype: object },
  name: string,
  constants: Record<string, number> = {},
): void {
  Object.defineProperty(type, "name", { value: name });
  const { prototype } = type;
  for (const key of Object.getOwnPropertyNames(prototype)) {
    if (key === "constructor") continue;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
    if (descriptor != null)
      Object.defineProperty(prototype, key, {
        ...descriptor,
        enumerable: true,
      });
  }
  for (const target of [type, prototype])
    for (const [key, value] of Object.entries(constants))
      Object.defineProperty(target, key, { value, enumerable: true });
  Object.defineProperty(prototype, Symbol.toStringTag, {
    configurable: true,
    value: name,
  });
}

export function family(prefix: string, names: string): Record<string, number> {
  return Object.fromEntries(
    names.split(" ").map((name, index) => [`${prefix}${name}`, index]),
  );
}

export class LengthValue {
  unit = "";
  number = 0;
  owner: Owner | null = null;
}

const LENGTH_UNITS = [
  "?",
  "",
  "%",
  "em",
  "ex",
  "px",
  "cm",
  "mm",
  "in",
  "pt",
  "pc",
];
const ABSOLUTE: Record<string, number> = {
  "?": 1,
  "": 1,
  px: 1,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  in: 96,
  pt: 96 / 72,
  pc: 16,
};
const RELATIVE = new Set([
  "%",
  "em",
  "ex",
  "ch",
  "rem",
  "vw",
  "vh",
  "vi",
  "vb",
  "vmin",
  "vmax",
  "svw",
  "svh",
  "lvw",
  "lvh",
  "dvw",
  "dvh",
]);
const LENGTH = new RegExp(`^(${NUMBER})(%|[a-z]+)?$`, "i");

function parseLength(text: string): LengthValue | null {
  const match = LENGTH.exec(text.trim());
  if (match == null) return null;
  const unit = (match[2] ?? "").toLowerCase();
  if (unit === "?" || (!Object.hasOwn(ABSOLUTE, unit) && !RELATIVE.has(unit)))
    return null;
  const value = new LengthValue();
  value.unit = unit;
  value.number = Math.fround(Number(match[1]));
  return value;
}

function unitType(unit: string): number {
  const index = LENGTH_UNITS.indexOf(unit);
  return index === -1 ? 0 : index;
}

export function lengthText(value: LengthValue): string {
  return `${format(value.number)}${value.unit === "?" ? "" : value.unit}`;
}

function scale(value: LengthValue, unit: string, context: string): number {
  const absolute = ABSOLUTE[unit];
  if (absolute != null) return absolute;
  const element = value.owner?.element;
  const scaled =
    element == null
      ? null
      : environment.resolve(element, unit, value.owner?.mode ?? "other");
  if (scaled == null)
    throw new DOMException(
      `${context}Could not resolve relative length.`,
      "NotSupportedError",
    );
  return scaled;
}

function copyLength(from: LengthValue, into: LengthValue): void {
  into.unit = from.unit;
  into.number = from.number;
}

export class SVGLength {
  readonly #value: LengthValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, LengthValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGLength");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #read(): LengthValue {
    this.#value.owner?.sync();
    return this.#value;
  }

  #write(context: string): LengthValue {
    if (this.#isReadOnly) throw readOnlyError(context);
    return this.#read();
  }

  #commit(): void {
    this.#value.owner?.commit();
  }

  get unitType(): number {
    return unitType(this.#read().unit);
  }

  get value(): number {
    const value = this.#read();
    return Math.fround(
      value.number * scale(value, value.unit, reading("value", "SVGLength")),
    );
  }

  set value(next: number) {
    const context = setting("value", "SVGLength");
    const number = float(next, context);
    const value = this.#write(context);
    value.number = Math.fround(number / scale(value, value.unit, context));
    this.#commit();
  }

  get valueInSpecifiedUnits(): number {
    return this.#read().number;
  }

  set valueInSpecifiedUnits(next: number) {
    const context = setting("valueInSpecifiedUnits", "SVGLength");
    const number = float(next, context);
    this.#write(context).number = number;
    this.#commit();
  }

  get valueAsString(): string {
    return lengthText(this.#read());
  }

  set valueAsString(next: string) {
    const context = setting("valueAsString", "SVGLength");
    const value = this.#write(context);
    const parsed = parseLength(next);
    if (parsed == null)
      throw new DOMException(
        `${context}The value provided ('${next}') is invalid.`,
        "SyntaxError",
      );
    copyLength(parsed, value);
    this.#commit();
  }

  newValueSpecifiedUnits(
    unitType: number,
    valueInSpecifiedUnits: number,
  ): void {
    const context = executing("newValueSpecifiedUnits", "SVGLength");
    required(context, 2, arguments.length);
    const type = unitType & 0xff_ff;
    const number = float(valueInSpecifiedUnits, context);
    const value = this.#write(context);
    if (type === 0 || type > 10)
      throw new DOMException(
        `${context}Cannot set value with unknown or invalid units (${type}).`,
        "NotSupportedError",
      );
    value.unit = LENGTH_UNITS[type] ?? "";
    value.number = number;
    this.#commit();
  }

  convertToSpecifiedUnits(unitType: number): void {
    const context = executing("convertToSpecifiedUnits", "SVGLength");
    required(context, 1, arguments.length);
    const type = unitType & 0xff_ff;
    const value = this.#write(context);
    if (type === 0 || type > 10)
      throw new DOMException(
        `${context}Cannot convert to unknown or invalid units (${type}).`,
        "NotSupportedError",
      );
    const unit = LENGTH_UNITS[type] ?? "";
    const user = value.number * scale(value, value.unit, context);
    value.number = Math.fround(user / scale(value, unit, context));
    value.unit = unit;
    this.#commit();
  }
}

export class AngleValue {
  unit = 1;
  number = 0;
  owner: Owner | null = null;
}

const ANGLE_UNITS = ["", "", "deg", "rad", "grad", "turn"];
const ANGLE = new RegExp(`^(${NUMBER})([a-z]+)?$`, "i");
const PI = Math.fround(Math.PI);
const f32 = Math.fround;

function toDegrees(number: number, unit: number): number {
  if (unit === 3) return f32(f32(number * 180) / PI);
  if (unit === 4) return f32(f32(number * 360) / 400);
  if (unit === 5) return f32(number * 360);
  return number;
}

function fromDegrees(number: number, unit: number): number {
  if (unit === 3) return f32(f32(number * PI) / 180);
  if (unit === 4) return f32(f32(number * 400) / 360);
  if (unit === 5) return f32(number / 360);
  return number;
}

function convertAngle(number: number, from: number, to: number): number {
  if (from === to || (from <= 2 && to <= 2)) return number;
  if (from === 3 && to === 4) return f32(f32(number * 200) / PI);
  if (from === 4 && to === 3) return f32(f32(number * PI) / 200);
  if (from === 5 && to === 4) return f32(number * 400);
  return fromDegrees(toDegrees(number, from), to);
}

export function parseAngle(text: string): AngleValue | null {
  const match = ANGLE.exec(text.trim());
  if (match == null || (match[2] != null && !ANGLE_UNITS.includes(match[2])))
    return null;
  const value = new AngleValue();
  value.unit = Math.max(1, ANGLE_UNITS.indexOf(match[2] ?? ""));
  value.number = Math.fround(Number(match[1]));
  return value;
}

export function angleText(value: AngleValue): string {
  if (value.unit === 5) return "0";
  return `${format(value.number)}${ANGLE_UNITS[value.unit] ?? ""}`;
}

function degrees(value: AngleValue): number {
  return toDegrees(value.number, value.unit);
}

export class SVGAngle {
  readonly #value: AngleValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, AngleValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGAngle");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #read(): AngleValue {
    this.#value.owner?.sync();
    return this.#value;
  }

  #write(context: string): AngleValue {
    if (this.#isReadOnly) throw readOnlyError(context);
    return this.#read();
  }

  get unitType(): number {
    const { unit } = this.#read();
    return unit === 5 ? 0 : unit;
  }

  get value(): number {
    return degrees(this.#read());
  }

  set value(next: number) {
    const context = setting("value", "SVGAngle");
    const number = float(next, context);
    const value = this.#write(context);
    value.number = fromDegrees(number, value.unit);
    this.#value.owner?.commit();
  }

  get valueInSpecifiedUnits(): number {
    return this.#read().number;
  }

  set valueInSpecifiedUnits(next: number) {
    const context = setting("valueInSpecifiedUnits", "SVGAngle");
    const number = float(next, context);
    this.#write(context).number = number;
    this.#value.owner?.commit();
  }

  get valueAsString(): string {
    return angleText(this.#read());
  }

  set valueAsString(next: string) {
    const context = setting("valueAsString", "SVGAngle");
    const value = this.#write(context);
    const parsed = parseAngle(next);
    if (parsed == null)
      throw new DOMException(
        `${context}The value provided ('${next}') is invalid.`,
        "SyntaxError",
      );
    value.unit = parsed.unit;
    value.number = parsed.number;
    this.#value.owner?.commit();
  }

  newValueSpecifiedUnits(
    unitType: number,
    valueInSpecifiedUnits: number,
  ): void {
    const context = executing("newValueSpecifiedUnits", "SVGAngle");
    required(context, 2, arguments.length);
    const type = unitType & 0xff_ff;
    const number = float(valueInSpecifiedUnits, context);
    const value = this.#write(context);
    if (type === 0 || type > 4)
      throw new DOMException(
        `${context}Cannot set value with unknown or invalid units (${type}).`,
        "NotSupportedError",
      );
    value.unit = type;
    value.number = number;
    this.#value.owner?.commit();
  }

  convertToSpecifiedUnits(unitType: number): void {
    const context = executing("convertToSpecifiedUnits", "SVGAngle");
    required(context, 1, arguments.length);
    const type = unitType & 0xff_ff;
    const value = this.#write(context);
    if (type === 0 || type > 4)
      throw new DOMException(
        `${context}Cannot convert to unknown or invalid units (${type}).`,
        "NotSupportedError",
      );
    value.number = convertAngle(value.number, value.unit, type);
    value.unit = type;
    this.#value.owner?.commit();
  }
}

export class NumberValue {
  number = 0;
  owner: Owner | null = null;
}

export class SVGNumber {
  readonly #value: NumberValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, NumberValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGNumber");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  get value(): number {
    this.#value.owner?.sync();
    return this.#value.number;
  }

  set value(next: number) {
    const context = setting("value", "SVGNumber");
    const number = float(next, context);
    if (this.#isReadOnly) throw readOnlyError(context);
    this.#value.owner?.sync();
    this.#value.number = number;
    this.#value.owner?.commit();
  }
}

export class PointValue {
  x = 0;
  y = 0;
  owner: Owner | null = null;
}

export class SVGPoint {
  readonly #value: PointValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, PointValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGPoint");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #set(axis: "x" | "y", next: unknown): void {
    const context = setting(axis, "SVGPoint");
    const number = float(next, context);
    if (this.#isReadOnly) throw readOnlyError(context);
    this.#value.owner?.sync();
    this.#value[axis] = number;
    this.#value.owner?.commit();
  }

  get x(): number {
    this.#value.owner?.sync();
    return this.#value.x;
  }

  set x(next: number) {
    this.#set("x", next);
  }

  get y(): number {
    this.#value.owner?.sync();
    return this.#value.y;
  }

  set y(next: number) {
    this.#set("y", next);
  }

  matrixTransform(matrix: SVGMatrix): SVGPoint {
    const context = executing("matrixTransform", "SVGPoint");
    required(context, 1, arguments.length);
    const [a, b, c, d, e, f] = matrixOf(matrix, context);
    const { x, y } = this;
    return point(a * x + c * y + e, b * x + d * y + f);
  }
}

export class RectValue {
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  owner: Owner | null = null;
}

type RectKey = "x" | "y" | "width" | "height";

export class SVGRect {
  readonly #value: RectValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, RectValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGRect");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #get(key: RectKey): number {
    this.#value.owner?.sync();
    return this.#value[key];
  }

  #set(key: RectKey, next: unknown): void {
    const context = setting(key, "SVGRect");
    const number = float(next, context);
    if (this.#isReadOnly) throw readOnlyError(context);
    this.#value.owner?.sync();
    this.#value[key] = number;
    this.#value.owner?.commit();
  }

  get x(): number {
    return this.#get("x");
  }

  set x(next: number) {
    this.#set("x", next);
  }

  get y(): number {
    return this.#get("y");
  }

  set y(next: number) {
    this.#set("y", next);
  }

  get width(): number {
    return this.#get("width");
  }

  set width(next: number) {
    this.#set("width", next);
  }

  get height(): number {
    return this.#get("height");
  }

  set height(next: number) {
    this.#set("height", next);
  }
}

class MatrixValue {
  values: Matrix = [1, 0, 0, 1, 0, 0];
  owner: Owner | null = null;
}

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (det === 0 || !Number.isFinite(det)) return null;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

function sinCos(degrees: number): [number, number] {
  const turns = degrees / 90;
  if (Number.isSafeInteger(turns))
    return (
      [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ] as const
    )[((turns % 4) + 4) % 4] as [number, number];
  const radians = (degrees * Math.PI) / 180;
  return [Math.sin(radians), Math.cos(radians)];
}

export function rotation(angle: number, cx = 0, cy = 0): Matrix {
  const [sin, cos] = sinCos(angle);
  return [
    cos,
    sin,
    -sin,
    cos,
    cx - cos * cx + sin * cy,
    cy - sin * cx - cos * cy,
  ];
}

const MATRIX_KEYS = ["a", "b", "c", "d", "e", "f"] as const;
const matrices = new WeakMap<object, MatrixValue>();
const readOnlyMatrices = new WeakMap<object, boolean>();

function matrixOf(matrix: unknown, context: string): Matrix {
  const value =
    typeof matrix === "object" && matrix != null
      ? matrices.get(matrix)
      : undefined;
  if (value == null)
    throw new TypeError(`${context}parameter 1 is not of type 'SVGMatrix'.`);
  value.owner?.sync();
  return value.values;
}

export class SVGMatrix {
  [key: string]: unknown;

  constructor(...args: [symbol?, MatrixValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGMatrix");
    matrices.set(this, value);
    readOnlyMatrices.set(this, isReadOnly);
  }

  #scaled(context: string, x: number, y: number): SVGMatrix {
    const [a, b, c, d, e, f] = matrixOf(this, context);
    return matrix([a * x, b * x, c * y, d * y, e, f]);
  }

  #then(context: string, other: Matrix): SVGMatrix {
    return matrix(multiply(matrixOf(this, context), other));
  }

  multiply(secondMatrix: SVGMatrix): SVGMatrix {
    const context = executing("multiply", "SVGMatrix");
    required(context, 1, arguments.length);
    const other = matrixOf(secondMatrix, context);
    return matrix(multiply(matrixOf(this, context), other));
  }

  inverse(): SVGMatrix {
    const context = executing("inverse", "SVGMatrix");
    const inverse = invert(matrixOf(this, context));
    if (inverse == null)
      throw new DOMException(
        `${context}The matrix is not invertible.`,
        "InvalidStateError",
      );
    return matrix(inverse);
  }

  translate(x: number, y: number): SVGMatrix {
    const context = executing("translate", "SVGMatrix");
    required(context, 2, arguments.length);
    return this.#then(context, [
      1,
      0,
      0,
      1,
      float(x, context),
      float(y, context),
    ]);
  }

  scale(scaleFactor: number): SVGMatrix {
    const context = executing("scale", "SVGMatrix");
    required(context, 1, arguments.length);
    const factor = float(scaleFactor, context);
    return this.#scaled(context, factor, factor);
  }

  scaleNonUniform(scaleFactorX: number, scaleFactorY: number): SVGMatrix {
    const context = executing("scaleNonUniform", "SVGMatrix");
    required(context, 2, arguments.length);
    return this.#scaled(
      context,
      float(scaleFactorX, context),
      float(scaleFactorY, context),
    );
  }

  rotate(angle: number): SVGMatrix {
    const context = executing("rotate", "SVGMatrix");
    required(context, 1, arguments.length);
    return this.#then(context, rotation(float(angle, context)));
  }

  rotateFromVector(x: number, y: number): SVGMatrix {
    const context = executing("rotateFromVector", "SVGMatrix");
    required(context, 2, arguments.length);
    const dx = float(x, context);
    const dy = float(y, context);
    if (dx === 0 || dy === 0)
      throw new DOMException(
        `${context}Arguments cannot be zero.`,
        "InvalidAccessError",
      );
    return this.#then(context, rotation((Math.atan2(dy, dx) * 180) / Math.PI));
  }

  flipX(): SVGMatrix {
    return this.#scaled(executing("flipX", "SVGMatrix"), -1, 1);
  }

  flipY(): SVGMatrix {
    return this.#scaled(executing("flipY", "SVGMatrix"), 1, -1);
  }

  skewX(angle: number): SVGMatrix {
    const context = executing("skewX", "SVGMatrix");
    required(context, 1, arguments.length);
    const [sin, cos] = sinCos(float(angle, context));
    return this.#then(context, [1, 0, sin / cos, 1, 0, 0]);
  }

  skewY(angle: number): SVGMatrix {
    const context = executing("skewY", "SVGMatrix");
    required(context, 1, arguments.length);
    const [sin, cos] = sinCos(float(angle, context));
    return this.#then(context, [1, sin / cos, 0, 1, 0, 0]);
  }
}

for (const [index, key] of MATRIX_KEYS.entries())
  Object.defineProperty(SVGMatrix.prototype, key, {
    configurable: true,
    get(this: SVGMatrix): number {
      return matrixOf(this, reading(key, "SVGMatrix"))[index] ?? 0;
    },
    set(this: SVGMatrix, next: unknown) {
      const context = setting(key, "SVGMatrix");
      const number = double(next, context);
      if (readOnlyMatrices.get(this) === true) throw readOnlyError(context);
      const value = matrices.get(this);
      if (value == null) throw new TypeError("Illegal invocation");
      value.owner?.sync();
      value.values[index] = number;
      value.owner?.commit();
    },
  });

export class AspectValue {
  align = 6;
  meetOrSlice = 1;
  owner: Owner | null = null;
}

const ALIGNMENTS = [
  "",
  "none",
  "xMinYMin",
  "xMidYMin",
  "xMaxYMin",
  "xMinYMid",
  "xMidYMid",
  "xMaxYMid",
  "xMinYMax",
  "xMidYMax",
  "xMaxYMax",
];

export function parseAspect(text: string): AspectValue | null {
  const words = text.trim().split(/[\t\n\f\r ]+/);
  const [align = "", meet = "meet"] = words;
  const index = ALIGNMENTS.indexOf(align);
  if (index < 1 || words.length > 2 || (meet !== "meet" && meet !== "slice"))
    return null;
  const value = new AspectValue();
  value.align = index;
  value.meetOrSlice = index === 1 || meet === "meet" ? 1 : 2;
  return value;
}

export function aspectText(value: AspectValue): string {
  return `${ALIGNMENTS[value.align] ?? ""} ${value.meetOrSlice === 2 ? "slice" : "meet"}`;
}

export class SVGPreserveAspectRatio {
  readonly #value: AspectValue;
  readonly #isReadOnly: boolean;

  constructor(...args: [symbol?, AspectValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null)
      throw illegal("SVGPreserveAspectRatio");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #set(key: "align" | "meetOrSlice", next: unknown, max: number): void {
    const context = setting(key, "SVGPreserveAspectRatio");
    if (this.#isReadOnly) throw readOnlyError(context);
    const number = Number(next) & 0xff_ff;
    if (number === 0 || number > max)
      throw new DOMException(
        `${context}The ${key === "align" ? "alignment" : "meetOrSlice"} provided is invalid.`,
        "NotSupportedError",
      );
    this.#value.owner?.sync();
    this.#value[key] = number;
    this.#value.owner?.commit();
  }

  get align(): number {
    this.#value.owner?.sync();
    return this.#value.align;
  }

  set align(next: number) {
    this.#set("align", next, 10);
  }

  get meetOrSlice(): number {
    this.#value.owner?.sync();
    return this.#value.meetOrSlice;
  }

  set meetOrSlice(next: number) {
    this.#set("meetOrSlice", next, 2);
  }
}

class TransformValue implements Owner {
  type = 1;
  angle = 0;
  center: [number, number] = [0, 0];
  readonly matrix = new MatrixValue();
  owner: Owner | null = null;

  constructor() {
    this.matrix.owner = this;
  }

  get element(): SNElement | null {
    return this.owner?.element ?? null;
  }

  get mode(): Mode {
    return "other";
  }

  sync(): void {
    this.owner?.sync();
  }

  commit(): void {
    this.type = 1;
    this.angle = 0;
    this.center = [0, 0];
    this.owner?.commit();
  }

  set(
    type: number,
    values: Matrix,
    angle = 0,
    center: [number, number] = [0, 0],
  ): void {
    this.type = type;
    this.angle = angle;
    this.center = center;
    this.matrix.values = values;
  }
}

const TRANSFORM_NAMES = [
  "",
  "matrix",
  "translate",
  "scale",
  "rotate",
  "skewX",
  "skewY",
];

function transformText(value: TransformValue): string {
  const [a, b, c, d, e, f] = value.matrix.values;
  const args: Array<number> =
    [
      [],
      [a, b, c, d, e, f],
      [e, f],
      [a, d],
      value.center[0] === 0 && value.center[1] === 0
        ? [value.angle]
        : [value.angle, ...value.center],
      [value.angle],
      [value.angle],
    ][value.type] ?? [];
  return `${TRANSFORM_NAMES[value.type] ?? ""}(${args.map((arg) => format(arg)).join(" ")})`;
}

const TRANSFORM =
  /^[\t\n\f\r ]*(matrix|translate|scale|rotate|skewX|skewY)[\t\n\f\r ]*\(([^)]*)\)[\t\n\f\r ]*,?/;
const ARITY: Record<string, ReadonlyArray<number>> = {
  matrix: [6],
  translate: [1, 2],
  scale: [1, 2],
  rotate: [1, 3],
  skewX: [1],
  skewY: [1],
};

export function parseTransforms(text: string): Array<TransformValue> | null {
  const out: Array<TransformValue> = [];
  let rest = text;
  while (rest.trim() !== "") {
    const match = TRANSFORM.exec(rest);
    if (match == null) return null;
    const [whole, name = "", inner = ""] = match;
    const args = numbers(inner);
    if (args == null || !(ARITY[name] ?? []).includes(args.length)) return null;
    out.push(
      transformFrom(
        name,
        args.map((arg) => Math.fround(arg)),
      ),
    );
    rest = rest.slice(whole.length);
  }
  return out;
}

function transformFrom(name: string, args: Array<number>): TransformValue {
  const value = new TransformValue();
  const [first = 0, second, third = 0] = args;
  const [sin, cos] = sinCos(first);
  const skew = sin / cos;
  switch (name) {
    case "matrix": {
      value.set(1, args.slice(0, 6) as Matrix);
      break;
    }
    case "translate": {
      value.set(2, [1, 0, 0, 1, first, second ?? 0]);
      break;
    }
    case "scale": {
      value.set(3, [first, 0, 0, second ?? first, 0, 0]);
      break;
    }
    case "rotate": {
      value.set(4, rotation(first, second ?? 0, third), first, [
        second ?? 0,
        third,
      ]);
      break;
    }
    case "skewX": {
      value.set(5, [1, 0, skew, 1, 0, 0], first);
      break;
    }
    default: {
      value.set(6, [1, skew, 0, 1, 0, 0], first);
    }
  }
  return value;
}

export class SVGTransform {
  readonly #value: TransformValue;
  readonly #isReadOnly: boolean;
  #matrix: SVGMatrix | null = null;

  constructor(...args: [symbol?, TransformValue?, boolean?]) {
    const [token, value, isReadOnly = false] = args;
    if (token !== TOKEN || value == null) throw illegal("SVGTransform");
    this.#value = value;
    this.#isReadOnly = isReadOnly;
  }

  #apply(
    member: string,
    count: number,
    present: number,
    raw: Array<unknown>,
    build: (
      args: Array<number>,
    ) => [number, Matrix, number?, [number, number]?],
  ): void {
    const context = executing(member, "SVGTransform");
    required(context, count, present);
    const args = raw.map((arg) => float(arg, context));
    if (this.#isReadOnly) throw readOnlyError(context);
    this.#value.sync();
    const [type, values, angle, center] = build(args);
    this.#value.set(type, values, angle, center);
    this.#value.owner?.commit();
  }

  get type(): number {
    this.#value.sync();
    return this.#value.type;
  }

  get matrix(): SVGMatrix {
    this.#matrix ??= new SVGMatrix(TOKEN, this.#value.matrix, this.#isReadOnly);
    return this.#matrix;
  }

  get angle(): number {
    this.#value.sync();
    return this.#value.angle;
  }

  setMatrix(matrix: SVGMatrix): void {
    const context = executing("setMatrix", "SVGTransform");
    required(context, 1, arguments.length);
    const values = [...matrixOf(matrix, context)] as Matrix;
    this.#apply("setMatrix", 1, 1, [], () => [1, values]);
  }

  setTranslate(tx: number, ty: number): void {
    this.#apply(
      "setTranslate",
      2,
      arguments.length,
      [tx, ty],
      ([x = 0, y = 0]) => [2, [1, 0, 0, 1, x, y]],
    );
  }

  setScale(sx: number, sy: number): void {
    this.#apply("setScale", 2, arguments.length, [sx, sy], ([x = 0, y = 0]) => [
      3,
      [x, 0, 0, y, 0, 0],
    ]);
  }

  setRotate(angle: number, cx: number, cy: number): void {
    this.#apply(
      "setRotate",
      3,
      arguments.length,
      [angle, cx, cy],
      ([a = 0, x = 0, y = 0]) => [4, rotation(a, x, y), a, [x, y]],
    );
  }

  setSkewX(angle: number): void {
    this.#apply("setSkewX", 1, arguments.length, [angle], ([a = 0]) => {
      const [sin, cos] = sinCos(a);
      return [5, [1, 0, sin / cos, 1, 0, 0], a];
    });
  }

  setSkewY(angle: number): void {
    this.#apply("setSkewY", 1, arguments.length, [angle], ([a = 0]) => {
      const [sin, cos] = sinCos(a);
      return [6, [1, sin / cos, 0, 1, 0, 0], a];
    });
  }
}

export class ListValue<T> implements Owner {
  items: Array<T> = [];
  owner: Owner | null = null;

  get element(): SNElement | null {
    return this.owner?.element ?? null;
  }

  get mode(): Mode {
    return this.owner?.mode ?? "other";
  }

  sync(): void {
    this.owner?.sync();
  }

  commit(): void {
    this.owner?.commit();
  }
}

type Owned = { owner: Owner | null };

type ItemKind<T> = {
  item: string;
  list: string;
  check: (item: unknown) => T | null;
  copy: (value: T) => T;
  wrap: (value: T, isReadOnly: boolean) => unknown;
  text: (value: T) => string;
  separator: string;
};

type ListState = {
  value: ListValue<unknown>;
  kind: ItemKind<unknown>;
  isReadOnly: boolean;
};

const lists = new WeakMap<object, ListState>();

function listOf(list: unknown): ListState {
  const state =
    typeof list === "object" && list != null ? lists.get(list) : undefined;
  if (state == null) throw new TypeError("Illegal invocation");
  state.value.sync();
  return state;
}

function isOwned(value: unknown): value is Owned {
  return typeof value === "object" && value != null && "owner" in value;
}

function adopt(state: ListState, item: unknown): unknown {
  const taken =
    isOwned(item) && item.owner != null ? state.kind.copy(item) : item;
  if (isOwned(taken)) taken.owner = state.value;
  return taken;
}

function release(item: unknown): void {
  if (isOwned(item)) item.owner = null;
}

function take(state: ListState, item: unknown, context: string): unknown {
  const value = state.kind.check(item);
  if (value == null)
    throw new TypeError(
      `${context}parameter 1 is not of type '${state.kind.item}'.`,
    );
  if (state.isReadOnly) throw readOnlyError(context);
  return value;
}

function bounded(state: ListState, index: unknown, context: string): number {
  const position = Number(index) >>> 0;
  const bound = state.value.items.length;
  if (position >= bound) throw indexError(context, position, bound);
  return position;
}

const LIST_ACCESSORS: PropertyDescriptorMap = {
  length: {
    configurable: true,
    enumerable: true,
    get(this: object): number {
      return listOf(this).value.items.length;
    },
  },
  numberOfItems: {
    configurable: true,
    enumerable: true,
    get(this: object): number {
      return listOf(this).value.items.length;
    },
  },
};

const LIST_METHODS = {
  clear(this: object): void {
    const state = listOf(this);
    if (state.isReadOnly)
      throw readOnlyError(executing("clear", state.kind.list));
    for (const item of state.value.items) release(item);
    state.value.items = [];
    state.value.commit();
  },
  initialize(this: object, newItem: unknown): unknown {
    const state = listOf(this);
    const context = executing("initialize", state.kind.list);
    required(context, 1, arguments.length);
    const value = take(state, newItem, context);
    for (const item of state.value.items) release(item);
    const adopted = adopt(state, value);
    state.value.items = [adopted];
    state.value.commit();
    return state.kind.wrap(adopted, false);
  },
  getItem(this: object, index: number): unknown {
    const state = listOf(this);
    const context = executing("getItem", state.kind.list);
    required(context, 1, arguments.length);
    const position = bounded(state, index, context);
    return state.kind.wrap(state.value.items[position], state.isReadOnly);
  },
  insertItemBefore(this: object, newItem: unknown, index: number): unknown {
    const state = listOf(this);
    const context = executing("insertItemBefore", state.kind.list);
    required(context, 2, arguments.length);
    const value = take(state, newItem, context);
    const position = Math.min(index >>> 0, state.value.items.length);
    const adopted = adopt(state, value);
    state.value.items.splice(position, 0, adopted);
    state.value.commit();
    return state.kind.wrap(adopted, false);
  },
  replaceItem(this: object, newItem: unknown, index: number): unknown {
    const state = listOf(this);
    const context = executing("replaceItem", state.kind.list);
    required(context, 2, arguments.length);
    const value = take(state, newItem, context);
    return replace(state, value, index, context);
  },
  removeItem(this: object, index: number): unknown {
    const state = listOf(this);
    const context = executing("removeItem", state.kind.list);
    required(context, 1, arguments.length);
    if (state.isReadOnly) throw readOnlyError(context);
    const position = bounded(state, index, context);
    const [removed] = state.value.items.splice(position, 1);
    release(removed);
    state.value.commit();
    return state.kind.wrap(removed, false);
  },
  appendItem(this: object, newItem: unknown): unknown {
    const state = listOf(this);
    const context = executing("appendItem", state.kind.list);
    required(context, 1, arguments.length);
    const value = take(state, newItem, context);
    const adopted = adopt(state, value);
    state.value.items.push(adopted);
    state.value.commit();
    return state.kind.wrap(adopted, false);
  },
};

function replace(
  state: ListState,
  value: unknown,
  index: unknown,
  context: string,
): unknown {
  const position = bounded(state, index, context);
  const adopted = adopt(state, value);
  release(state.value.items[position]);
  state.value.items[position] = adopted;
  state.value.commit();
  return state.kind.wrap(adopted, false);
}

function isIndex(key: string | symbol): key is string {
  return typeof key === "string" && /^(?:0|[1-9]\d*)$/.test(key);
}

function listClass(
  name: string,
  extra: PropertyDescriptorMap = {},
): new (...args: Array<unknown>) => object {
  const type = class {
    constructor() {
      throw illegal(name);
    }
  };
  Object.defineProperties(type.prototype, {
    ...LIST_ACCESSORS,
    ...Object.getOwnPropertyDescriptors(LIST_METHODS),
    ...extra,
    [Symbol.iterator]: {
      configurable: true,
      writable: true,
      value: Array.prototype.values,
    },
  });
  expose(type, name);
  return type;
}

export function makeList<T>(
  type: { prototype: object },
  kind: ItemKind<T>,
  value: ListValue<T>,
  isReadOnly: boolean,
): object {
  const state: ListState = {
    value,
    kind: kind as ItemKind<unknown>,
    isReadOnly,
  };
  const target: object = Object.create(type.prototype) as object;
  const items = (): Array<unknown> => {
    state.value.sync();
    return state.value.items;
  };
  const proxy = new Proxy(target, {
    get(target, key, receiver) {
      if (isIndex(key)) {
        const item = items()[Number(key)];
        return item === undefined
          ? undefined
          : kind.wrap(item as T, isReadOnly);
      }
      return Reflect.get(target, key, receiver) as unknown;
    },
    has(target, key) {
      if (isIndex(key)) return Number(key) < items().length;
      return Reflect.has(target, key);
    },
    set(target, key, next, receiver) {
      if (!isIndex(key)) return Reflect.set(target, key, next, receiver);
      const context = `Failed to set an indexed property [${key}] on '${kind.list}': `;
      const checked = kind.check(next);
      if (checked == null)
        throw new TypeError(
          `${context}The provided value is not of type '${kind.item}'.`,
        );
      if (isReadOnly) throw readOnlyError(context);
      state.value.sync();
      replace(state, checked, key, context);
      return true;
    },
    deleteProperty(target, key) {
      if (isIndex(key)) return Number(key) >= items().length;
      return Reflect.deleteProperty(target, key);
    },
    defineProperty(target, key, descriptor) {
      if (isIndex(key)) return false;
      return Reflect.defineProperty(target, key, descriptor);
    },
    ownKeys(target) {
      return [
        ...items().map((_, index) => String(index)),
        ...Reflect.ownKeys(target),
      ];
    },
    getOwnPropertyDescriptor(target, key) {
      if (!isIndex(key)) return Reflect.getOwnPropertyDescriptor(target, key);
      const item = items()[Number(key)];
      return item === undefined
        ? undefined
        : {
            value: kind.wrap(item as T, isReadOnly),
            writable: true,
            enumerable: true,
            configurable: true,
          };
    },
  });
  lists.set(proxy, state);
  return proxy;
}

export function serializeList<T>(
  kind: ItemKind<T>,
  value: ListValue<T>,
): string | null {
  return value.items.length === 0
    ? null
    : value.items.map((item) => kind.text(item)).join(kind.separator);
}

function stateOfValue<T extends Owned>(
  item: unknown,
  type: new (...args: Array<never>) => object,
  values: WeakMap<object, T>,
): T | null {
  return item instanceof type ? (values.get(item) ?? null) : null;
}

const lengthValues = new WeakMap<object, LengthValue>();
const numberValues = new WeakMap<object, NumberValue>();
const pointValues = new WeakMap<object, PointValue>();
const transformValues = new WeakMap<object, TransformValue>();
const angleValues = new WeakMap<object, AngleValue>();

function tracked<T extends object, V>(
  map: WeakMap<object, V>,
  build: (value: V, isReadOnly: boolean) => T,
): (value: V, isReadOnly: boolean) => T {
  return (value, isReadOnly) => {
    const made = build(value, isReadOnly);
    map.set(made, value);
    return made;
  };
}

export const length = tracked(
  lengthValues,
  (value: LengthValue, isReadOnly) => new SVGLength(TOKEN, value, isReadOnly),
);
export const angle = tracked(
  angleValues,
  (value: AngleValue, isReadOnly) => new SVGAngle(TOKEN, value, isReadOnly),
);
const numberItem = tracked(
  numberValues,
  (value: NumberValue, isReadOnly) => new SVGNumber(TOKEN, value, isReadOnly),
);
const pointItem = tracked(
  pointValues,
  (value: PointValue, isReadOnly) => new SVGPoint(TOKEN, value, isReadOnly),
);
export const transform = tracked(
  transformValues,
  (value: TransformValue, isReadOnly) =>
    new SVGTransform(TOKEN, value, isReadOnly),
);

export const SVGLengthList = listClass("SVGLengthList");
export const SVGNumberList = listClass("SVGNumberList");
export const SVGPointList = listClass("SVGPointList");
export const SVGStringList = listClass("SVGStringList");
export const SVGTransformList = listClass("SVGTransformList", {
  consolidate: {
    configurable: true,
    writable: true,
    value(this: object): unknown {
      const state = listOf(this);
      if (state.isReadOnly)
        throw readOnlyError(executing("consolidate", "SVGTransformList"));
      const items = state.value.items as Array<TransformValue>;
      if (items.length === 0) return null;
      const merged = new TransformValue();
      merged.matrix.values = consolidated(items);
      merged.owner = state.value;
      for (const item of items) release(item);
      state.value.items = [merged];
      return transform(merged, false);
    },
  },
  createSVGTransformFromMatrix: {
    configurable: true,
    writable: true,
    value(this: object, matrix: unknown): unknown {
      const context = executing(
        "createSVGTransformFromMatrix",
        "SVGTransformList",
      );
      listOf(this);
      required(context, 1, arguments.length);
      return freeTransform(matrixOf(matrix, context));
    },
  },
});

export function angleValueOf(item: unknown): AngleValue | null {
  return stateOfValue(item, SVGAngle, angleValues);
}

export function matrixValues(item: unknown, context: string): Matrix {
  return matrixOf(item, context);
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
): SVGRect {
  const value = new RectValue();
  Object.assign(value, {
    x: Math.fround(x),
    y: Math.fround(y),
    width: Math.fround(width),
    height: Math.fround(height),
  });
  return new SVGRect(TOKEN, value);
}

export function boundRect(value: RectValue, isReadOnly: boolean): SVGRect {
  return new SVGRect(TOKEN, value, isReadOnly);
}

export function point(x: number, y: number): SVGPoint {
  const value = new PointValue();
  value.x = Math.fround(x);
  value.y = Math.fround(y);
  return pointItem(value, false);
}

export function matrix(values: Matrix): SVGMatrix {
  const value = new MatrixValue();
  value.values = [...values];
  return new SVGMatrix(TOKEN, value);
}

export function aspect(
  value: AspectValue,
  isReadOnly: boolean,
): SVGPreserveAspectRatio {
  return new SVGPreserveAspectRatio(TOKEN, value, isReadOnly);
}

export function freeTransform(
  values: Matrix = [1, 0, 0, 1, 0, 0],
): SVGTransform {
  const value = new TransformValue();
  value.matrix.values = [...values];
  return transform(value, false);
}

export const LENGTH_ITEM: ItemKind<LengthValue> = {
  item: "SVGLength",
  list: "SVGLengthList",
  check: (item) => stateOfValue(item, SVGLength, lengthValues),
  copy: (value) => {
    const copy = new LengthValue();
    copyLength(value, copy);
    return copy;
  },
  wrap: length,
  text: lengthText,
  separator: " ",
};

export const NUMBER_ITEM: ItemKind<NumberValue> = {
  item: "SVGNumber",
  list: "SVGNumberList",
  check: (item) => stateOfValue(item, SVGNumber, numberValues),
  copy: (value) => Object.assign(new NumberValue(), { number: value.number }),
  wrap: numberItem,
  text: (value) => format(value.number),
  separator: " ",
};

export const POINT_ITEM: ItemKind<PointValue> = {
  item: "SVGPoint",
  list: "SVGPointList",
  check: (item) => stateOfValue(item, SVGPoint, pointValues),
  copy: (value) => Object.assign(new PointValue(), { x: value.x, y: value.y }),
  wrap: pointItem,
  text: (value) => `${format(value.x)} ${format(value.y)}`,
  separator: " ",
};

export const TRANSFORM_ITEM: ItemKind<TransformValue> = {
  item: "SVGTransform",
  list: "SVGTransformList",
  check: (item) => stateOfValue(item, SVGTransform, transformValues),
  copy: (value) => {
    const copy = new TransformValue();
    copy.set(value.type, [...value.matrix.values], value.angle, [
      ...value.center,
    ]);
    return copy;
  },
  wrap: transform,
  text: transformText,
  separator: " ",
};

export function stringItem(separator: string): ItemKind<string> {
  return {
    item: "DOMString",
    list: "SVGStringList",
    check: String,
    copy: (value) => value,
    wrap: (value) => value,
    text: (value) => value,
    separator,
  };
}

export function parseLengths(text: string): Array<LengthValue> | null {
  const out: Array<LengthValue> = [];
  const parts = text.trim().split(/[\t\n\f\r ]*,[\t\n\f\r ]*|[\t\n\f\r ]+/);
  if (text.trim() === "") return out;
  for (const part of parts) {
    const value = parseLength(part);
    if (value == null) return null;
    out.push(value);
  }
  return out;
}

export function parseLengthValue(text: string): LengthValue | null {
  return parseLength(text);
}

export function parsePoints(text: string): Array<PointValue> | null {
  const out: Array<PointValue> = [];
  const pattern = new RegExp(`^${NUMBER}`, "i");
  let rest = text.trim();
  while (rest !== "") {
    const first = pattern.exec(rest);
    if (first == null) return null;
    rest = rest.slice(first[0].length);
    rest = rest.slice((SEPARATOR.exec(rest)?.[0] ?? "").length);
    const second = pattern.exec(rest);
    if (second == null) return rest === "" ? out : null;
    rest = rest.slice(second[0].length);
    out.push(
      Object.assign(new PointValue(), {
        x: Math.fround(Number(first[0])),
        y: Math.fround(Number(second[0])),
      }),
    );
    rest = rest.slice((SEPARATOR.exec(rest)?.[0] ?? "").length);
  }
  return out;
}

export function parseStrings(text: string, separator: string): Array<string> {
  if (separator === ",") {
    if (text.trim() === "") return [];
    return text.split(",").map((part) => part.trim());
  }
  return text.split(SPACE).filter((part) => part !== "");
}

export function createLength(): SVGLength {
  return length(new LengthValue(), false);
}

export function createAngle(): SVGAngle {
  return angle(new AngleValue(), false);
}

export function createNumber(): SVGNumber {
  return numberItem(new NumberValue(), false);
}

export { TOKEN };

export class SVGUnitTypes {
  constructor() {
    throw illegal("SVGUnitTypes");
  }
}

type AnimatedField = {
  get: () => unknown;
  set: (value: unknown) => void;
  anim: () => unknown;
};

function animatedClass(
  name: string,
  isWritable: boolean,
): new (...args: Array<unknown>) => object {
  const fields = new WeakMap<object, AnimatedField>();
  const type = class {
    constructor(...args: Array<unknown>) {
      const [token, field] = args;
      if (token !== TOKEN || field == null) throw illegal(name);
      fields.set(this, field as AnimatedField);
    }
  };
  const field = (self: object): AnimatedField => {
    const found = fields.get(self);
    if (found == null) throw new TypeError("Illegal invocation");
    return found;
  };
  Object.defineProperties(type.prototype, {
    baseVal: {
      configurable: true,
      get(this: object) {
        return field(this).get();
      },
      ...(isWritable && {
        set(this: object, value: unknown) {
          field(this).set(value);
        },
      }),
    },
    animVal: {
      configurable: true,
      get(this: object) {
        return field(this).anim();
      },
    },
  });
  expose(type, name);
  return type;
}

export const SVGAnimatedLength = animatedClass("SVGAnimatedLength", false);
export const SVGAnimatedLengthList = animatedClass(
  "SVGAnimatedLengthList",
  false,
);
export const SVGAnimatedNumber = animatedClass("SVGAnimatedNumber", true);
export const SVGAnimatedNumberList = animatedClass(
  "SVGAnimatedNumberList",
  false,
);
export const SVGAnimatedInteger = animatedClass("SVGAnimatedInteger", true);
export const SVGAnimatedBoolean = animatedClass("SVGAnimatedBoolean", true);
export const SVGAnimatedEnumeration = animatedClass(
  "SVGAnimatedEnumeration",
  true,
);
export const SVGAnimatedAngle = animatedClass("SVGAnimatedAngle", false);
export const SVGAnimatedRect = animatedClass("SVGAnimatedRect", false);
export const SVGAnimatedPreserveAspectRatio = animatedClass(
  "SVGAnimatedPreserveAspectRatio",
  false,
);
export const SVGAnimatedTransformList = animatedClass(
  "SVGAnimatedTransformList",
  false,
);

function consolidated(values: Array<TransformValue>): Matrix {
  let out: Matrix = [1, 0, 0, 1, 0, 0];
  for (const value of values) out = multiply(out, value.matrix.values);
  return out;
}

const SVG_TRANSFORM_CONSTANTS = family(
  "SVG_TRANSFORM_",
  "UNKNOWN MATRIX TRANSLATE SCALE ROTATE SKEWX SKEWY",
);

expose(
  SVGLength,
  "SVGLength",
  family(
    "SVG_LENGTHTYPE_",
    "UNKNOWN NUMBER PERCENTAGE EMS EXS PX CM MM IN PT PC",
  ),
);
expose(
  SVGAngle,
  "SVGAngle",
  family("SVG_ANGLETYPE_", "UNKNOWN UNSPECIFIED DEG RAD GRAD"),
);
expose(SVGNumber, "SVGNumber");
expose(SVGPoint, "SVGPoint");
expose(SVGRect, "SVGRect");
expose(SVGMatrix, "SVGMatrix");
expose(SVGPreserveAspectRatio, "SVGPreserveAspectRatio", {
  ...family(
    "SVG_PRESERVEASPECTRATIO_",
    "UNKNOWN NONE XMINYMIN XMIDYMIN XMAXYMIN XMINYMID XMIDYMID XMAXYMID XMINYMAX XMIDYMAX XMAXYMAX",
  ),
  ...family("SVG_MEETORSLICE_", "UNKNOWN MEET SLICE"),
});
expose(SVGTransform, "SVGTransform", SVG_TRANSFORM_CONSTANTS);
expose(
  SVGUnitTypes,
  "SVGUnitTypes",
  family("SVG_UNIT_TYPE_", "UNKNOWN USERSPACEONUSE OBJECTBOUNDINGBOX"),
);
