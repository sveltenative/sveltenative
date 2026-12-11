import { registerHostType } from "./host-types.ts";
import { idl, slotted } from "./idl.ts";

type Matrix = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type DOMMatrixInit = {
  a?: number;
  b?: number;
  c?: number;
  d?: number;
  e?: number;
  f?: number;
  m11?: number;
  m12?: number;
  m21?: number;
  m22?: number;
  m41?: number;
  m42?: number;
  is2D?: boolean;
};

const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(left: Matrix, right: Matrix): Matrix {
  const out: Matrix = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++)
        sum += (left[k * 4 + row] ?? 0) * (right[column * 4 + k] ?? 0);
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

function fromInit(init: DOMMatrixInit): Matrix {
  const a = init.a ?? init.m11 ?? 1;
  const b = init.b ?? init.m12 ?? 0;
  const c = init.c ?? init.m21 ?? 0;
  const d = init.d ?? init.m22 ?? 1;
  const e = init.e ?? init.m41 ?? 0;
  const f = init.f ?? init.m42 ?? 0;
  return [a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, e, f, 0, 1];
}

function invert(m: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = [m[0], m[1], m[4], m[5], m[12], m[13]];
  const det = a * d - b * c;
  if (det === 0 || !Number.isFinite(det)) return null;
  return [
    d / det,
    -b / det,
    0,
    0,
    -c / det,
    a / det,
    0,
    0,
    0,
    0,
    1,
    0,
    (c * f - d * e) / det,
    (b * e - a * f) / det,
    0,
    1,
  ];
}

const points = slotted<{ x: number; y: number; z: number; w: number }>();

export class DOMPointReadOnly {
  static fromPoint(init: {
    x?: number;
    y?: number;
    z?: number;
    w?: number;
  }): DOMPointReadOnly {
    return new this(init.x, init.y, init.z, init.w);
  }

  constructor(x = 0, y = 0, z = 0, w = 1) {
    points.slots.set(this, {
      x: Number(x),
      y: Number(y),
      z: Number(z),
      w: Number(w),
    });
  }

  get x(): number {
    return points.slot(this).x;
  }

  get y(): number {
    return points.slot(this).y;
  }

  get z(): number {
    return points.slot(this).z;
  }

  get w(): number {
    return points.slot(this).w;
  }

  matrixTransform(init: DOMMatrixInit): DOMPoint {
    const m =
      init instanceof DOMMatrixReadOnly ? matrixOf(init).m : fromInit(init);
    const { x, y, z, w } = points.slot(this);
    return new DOMPoint(
      m[0] * x + m[4] * y + m[8] * z + m[12] * w,
      m[1] * x + m[5] * y + m[9] * z + m[13] * w,
      m[2] * x + m[6] * y + m[10] * z + m[14] * w,
      m[3] * x + m[7] * y + m[11] * z + m[15] * w,
    );
  }

  toJSON(): Record<string, number> {
    const { x, y, z, w } = points.slot(this);
    return { x, y, z, w };
  }
}

export class DOMPoint extends DOMPointReadOnly {
  override get x(): number {
    return points.slot(this).x;
  }

  override set x(value: unknown) {
    points.slot(this).x = Number(value);
  }

  override get y(): number {
    return points.slot(this).y;
  }

  override set y(value: unknown) {
    points.slot(this).y = Number(value);
  }

  override get z(): number {
    return points.slot(this).z;
  }

  override set z(value: unknown) {
    points.slot(this).z = Number(value);
  }

  override get w(): number {
    return points.slot(this).w;
  }

  override set w(value: unknown) {
    points.slot(this).w = Number(value);
  }
}

idl(DOMPointReadOnly);
idl(DOMPoint);

export type DOMRectInit = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
};

type RectValues = [number, number, number, number];

const rects = new WeakMap<DOMRectReadOnly, RectValues>();
const listToken = Symbol("DOMRectList");

function valuesOf(rect: DOMRectReadOnly): RectValues {
  const values = rects.get(rect);
  if (values == null) throw new TypeError("Illegal invocation");
  return values;
}

export class DOMRectReadOnly {
  static fromRect(other: DOMRectInit = {}): DOMRectReadOnly {
    return new this(other.x, other.y, other.width, other.height);
  }

  constructor(
    x: unknown = 0,
    y: unknown = 0,
    width: unknown = 0,
    height: unknown = 0,
  ) {
    rects.set(this, [Number(x), Number(y), Number(width), Number(height)]);
  }

  get x(): number {
    return valuesOf(this)[0];
  }

  get y(): number {
    return valuesOf(this)[1];
  }

  get width(): number {
    return valuesOf(this)[2];
  }

  get height(): number {
    return valuesOf(this)[3];
  }

  get top(): number {
    const [, y, , height] = valuesOf(this);
    return Math.min(y, y + height);
  }

  get right(): number {
    const [x, , width] = valuesOf(this);
    return Math.max(x, x + width);
  }

  get bottom(): number {
    const [, y, , height] = valuesOf(this);
    return Math.max(y, y + height);
  }

  get left(): number {
    const [x, , width] = valuesOf(this);
    return Math.min(x, x + width);
  }

  toJSON(): Record<string, number> {
    return {
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
      top: this.top,
      right: this.right,
      bottom: this.bottom,
      left: this.left,
    };
  }
}

export class DOMRect extends DOMRectReadOnly {
  static override fromRect(other: DOMRectInit = {}): DOMRect {
    return new this(other.x, other.y, other.width, other.height);
  }

  override get x(): number {
    return valuesOf(this)[0];
  }

  override set x(value: unknown) {
    valuesOf(this)[0] = Number(value);
  }

  override get y(): number {
    return valuesOf(this)[1];
  }

  override set y(value: unknown) {
    valuesOf(this)[1] = Number(value);
  }

  override get width(): number {
    return valuesOf(this)[2];
  }

  override set width(value: unknown) {
    valuesOf(this)[2] = Number(value);
  }

  override get height(): number {
    return valuesOf(this)[3];
  }

  override set height(value: unknown) {
    valuesOf(this)[3] = Number(value);
  }
}

export class DOMRectList {
  readonly [index: number]: DOMRect;

  readonly #rects: Array<DOMRect>;

  constructor(token?: symbol, list: Array<DOMRect> = []) {
    if (token !== listToken)
      throw new TypeError(
        "Failed to construct 'DOMRectList': Illegal constructor",
      );
    this.#rects = list;
    for (const [index, rect] of list.entries())
      Object.defineProperty(this, index, {
        value: rect,
        enumerable: true,
        configurable: true,
      });
  }

  get length(): number {
    return this.#rects.length;
  }

  item(...args: Array<unknown>): DOMRect | null {
    if (args.length === 0)
      throw new TypeError(
        "Failed to execute 'item' on 'DOMRectList': 1 argument required, but only 0 present.",
      );
    return this.#rects[Number(args[0]) >>> 0] ?? null;
  }

  [Symbol.iterator](): IterableIterator<DOMRect> {
    return this.#rects.values();
  }
}

idl(DOMRectReadOnly);
idl(DOMRect);
idl(DOMRectList);

export function rectList(list: Array<DOMRect>): DOMRectList {
  return new DOMRectList(listToken, list);
}

for (const Rect of [DOMRect, DOMRectReadOnly])
  registerHostType({
    name: Rect.name,
    matches: (value) => value instanceof Rect,
    clone: (value) => [...valuesOf(value as DOMRectReadOnly)],
    create: ([x = 0, y = 0, width = 0, height = 0]) =>
      new Rect(x, y, width, height),
  });

type Quad = [DOMPoint, DOMPoint, DOMPoint, DOMPoint];

const quads = slotted<{ points: Quad }>();

function dictionary(
  value: unknown,
  type: string,
  context: string,
): Record<string, unknown> {
  if (value == null) return {};
  if (typeof value !== "object" && typeof value !== "function")
    throw new TypeError(
      `${context}The provided value is not of type '${type}'.`,
    );
  return value as Record<string, unknown>;
}

function member(
  init: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const value = init[key];
  return value === undefined ? fallback : Number(value);
}

function pointFrom(value: unknown, context: string): DOMPoint {
  const init = dictionary(value, "DOMPointInit", context);
  const w = member(init, "w", 1);
  const x = member(init, "x", 0);
  const y = member(init, "y", 0);
  const z = member(init, "z", 0);
  return new DOMPoint(x, y, z, w);
}

export class DOMQuad {
  static fromRect(...args: [other?: unknown]): DOMQuad {
    const init = dictionary(
      args[0],
      "DOMRectInit",
      "Failed to execute 'fromRect' on 'DOMQuad': ",
    );
    const height = member(init, "height", 0);
    const width = member(init, "width", 0);
    const x = member(init, "x", 0);
    const y = member(init, "y", 0);
    return new DOMQuad(
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    );
  }

  static fromQuad(...args: [other?: unknown]): DOMQuad {
    const context = "Failed to execute 'fromQuad' on 'DOMQuad': ";
    const init = dictionary(args[0], "DOMQuadInit", context);
    const points = ["p1", "p2", "p3", "p4"].map((key) =>
      pointFrom(
        init[key],
        `${context}Failed to read the '${key}' property from 'DOMQuadInit': `,
      ),
    );
    return new DOMQuad(...points);
  }

  constructor(...args: Array<unknown>) {
    const context = "Failed to construct 'DOMQuad': ";
    const [p1, p2, p3, p4] = [0, 1, 2, 3].map((index) =>
      pointFrom(args[index], context),
    ) as Quad;
    quads.slots.set(this, { points: [p1, p2, p3, p4] });
  }

  get p1(): DOMPoint {
    return quads.slot(this).points[0];
  }

  get p2(): DOMPoint {
    return quads.slot(this).points[1];
  }

  get p3(): DOMPoint {
    return quads.slot(this).points[2];
  }

  get p4(): DOMPoint {
    return quads.slot(this).points[3];
  }

  getBounds(): DOMRect {
    const { points } = quads.slot(this);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return new DOMRect(
      left,
      top,
      Math.max(...xs) - left,
      Math.max(...ys) - top,
    );
  }

  toJSON(): Record<string, DOMPoint> {
    const [p1, p2, p3, p4] = quads.slot(this).points;
    return { p1, p2, p3, p4 };
  }
}

idl(DOMQuad);

registerHostType({
  name: "DOMQuad",
  matches: (value) => value instanceof DOMQuad,
  clone: (value) =>
    quads
      .slot(value)
      .points.flatMap((point) => [point.x, point.y, point.z, point.w]),
  create: (values) =>
    new DOMQuad(
      ...[0, 4, 8, 12].map((start) => {
        const [x, y, z, w] = values.slice(start, start + 4);
        return { x, y, z, w };
      }),
    ),
});

const matrices = slotted<{ m: Matrix; flat: boolean }>();

function matrixOf(matrix: DOMMatrixReadOnly): { m: Matrix; flat: boolean } {
  return matrices.slot(matrix);
}

export function setMatrix2D(matrix: DOMMatrixReadOnly, is2D: boolean): void {
  matrixOf(matrix).flat = is2D;
}

export class DOMMatrixReadOnly {
  static fromMatrix(init: DOMMatrixInit = {}): DOMMatrix {
    const matrix = new DOMMatrix();
    matrixOf(matrix).m = fromInit(init);
    return matrix;
  }

  static fromFloat64Array(array: Float64Array): DOMMatrix {
    return new DOMMatrix(array);
  }

  static fromFloat32Array(array: Float32Array): DOMMatrix {
    return new DOMMatrix(array);
  }

  constructor(init?: string | ArrayLike<number>) {
    const slot = { m: [...IDENTITY] as Matrix, flat: true };
    matrices.slots.set(this, slot);
    if (init == null || typeof init === "string") return;
    if (init.length === 6) {
      const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = [
        ...(Array.prototype.slice.call(init) as Array<number>),
      ];
      slot.m = fromInit({ a, b, c, d, e, f });
    } else if (init.length === 16) {
      slot.m = Array.prototype.slice.call(init) as Matrix;
      slot.flat = false;
    } else {
      throw new TypeError(
        "Failed to construct 'DOMMatrix': The sequence must contain 6 elements for a 2D matrix or 16 elements for a 3D matrix.",
      );
    }
  }

  get a(): number {
    return matrixOf(this).m[0];
  }

  get b(): number {
    return matrixOf(this).m[1];
  }

  get c(): number {
    return matrixOf(this).m[4];
  }

  get d(): number {
    return matrixOf(this).m[5];
  }

  get e(): number {
    return matrixOf(this).m[12];
  }

  get f(): number {
    return matrixOf(this).m[13];
  }

  get m11(): number {
    return matrixOf(this).m[0];
  }

  get m12(): number {
    return matrixOf(this).m[1];
  }

  get m13(): number {
    return matrixOf(this).m[2];
  }

  get m14(): number {
    return matrixOf(this).m[3];
  }

  get m21(): number {
    return matrixOf(this).m[4];
  }

  get m22(): number {
    return matrixOf(this).m[5];
  }

  get m23(): number {
    return matrixOf(this).m[6];
  }

  get m24(): number {
    return matrixOf(this).m[7];
  }

  get m31(): number {
    return matrixOf(this).m[8];
  }

  get m32(): number {
    return matrixOf(this).m[9];
  }

  get m33(): number {
    return matrixOf(this).m[10];
  }

  get m34(): number {
    return matrixOf(this).m[11];
  }

  get m41(): number {
    return matrixOf(this).m[12];
  }

  get m42(): number {
    return matrixOf(this).m[13];
  }

  get m43(): number {
    return matrixOf(this).m[14];
  }

  get m44(): number {
    return matrixOf(this).m[15];
  }

  get is2D(): boolean {
    return matrixOf(this).flat;
  }

  get isIdentity(): boolean {
    return matrixOf(this).m.every((value, index) => value === IDENTITY[index]);
  }

  multiply(other: DOMMatrixInit): DOMMatrix {
    const { m, flat } = matrixOf(this);
    const right =
      other instanceof DOMMatrixReadOnly ? matrixOf(other).m : fromInit(other);
    const out = new DOMMatrix();
    Object.assign(matrixOf(out), {
      m: multiply(m, right),
      flat: flat && (!(other instanceof DOMMatrixReadOnly) || other.is2D),
    });
    return out;
  }

  translate(x = 0, y = 0): DOMMatrix {
    return this.multiply({ e: x, f: y });
  }

  scale(x = 1, y = x): DOMMatrix {
    return this.multiply({ a: x, d: y });
  }

  rotate(degrees = 0): DOMMatrix {
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return this.multiply({ a: cos, b: sin, c: -sin, d: cos });
  }

  inverse(): DOMMatrix {
    const { m } = matrixOf(this);
    const out = new DOMMatrix();
    matrixOf(out).m = invert(m) ?? (IDENTITY.map(() => NaN) as Matrix);
    return out;
  }

  flipX(): DOMMatrix {
    return this.multiply({ a: -1 });
  }

  flipY(): DOMMatrix {
    return this.multiply({ d: -1 });
  }

  transformPoint(
    point: { x?: number; y?: number; z?: number; w?: number } = {},
  ): DOMPoint {
    return DOMPointReadOnly.fromPoint(point).matrixTransform(this);
  }

  toFloat64Array(): Float64Array {
    return Float64Array.from(matrixOf(this).m);
  }

  toFloat32Array(): Float32Array {
    return Float32Array.from(matrixOf(this).m);
  }

  toJSON(): Record<string, number | boolean> {
    return {
      a: this.a,
      b: this.b,
      c: this.c,
      d: this.d,
      e: this.e,
      f: this.f,
      is2D: this.is2D,
      isIdentity: this.isIdentity,
    };
  }

  toString(): string {
    const { m, flat } = matrixOf(this);
    return flat
      ? `matrix(${[m[0], m[1], m[4], m[5], m[12], m[13]].join(", ")})`
      : `matrix3d(${m.join(", ")})`;
  }
}

export class DOMMatrix extends DOMMatrixReadOnly {
  override get a(): number {
    return matrixOf(this).m[0];
  }

  override set a(value: unknown) {
    matrixOf(this).m[0] = Number(value);
  }

  override get b(): number {
    return matrixOf(this).m[1];
  }

  override set b(value: unknown) {
    matrixOf(this).m[1] = Number(value);
  }

  override get c(): number {
    return matrixOf(this).m[4];
  }

  override set c(value: unknown) {
    matrixOf(this).m[4] = Number(value);
  }

  override get d(): number {
    return matrixOf(this).m[5];
  }

  override set d(value: unknown) {
    matrixOf(this).m[5] = Number(value);
  }

  override get e(): number {
    return matrixOf(this).m[12];
  }

  override set e(value: unknown) {
    matrixOf(this).m[12] = Number(value);
  }

  override get f(): number {
    return matrixOf(this).m[13];
  }

  override set f(value: unknown) {
    matrixOf(this).m[13] = Number(value);
  }

  multiplySelf(other: DOMMatrixInit): this {
    matrixOf(this).m = matrixOf(this.multiply(other)).m;
    return this;
  }

  preMultiplySelf(other: DOMMatrixInit): this {
    const slot = matrixOf(this);
    const left =
      other instanceof DOMMatrixReadOnly ? matrixOf(other).m : fromInit(other);
    slot.m = multiply(left, slot.m);
    return this;
  }

  translateSelf(x = 0, y = 0): this {
    return this.multiplySelf({ e: x, f: y });
  }

  scaleSelf(x = 1, y = x): this {
    return this.multiplySelf({ a: x, d: y });
  }

  rotateSelf(degrees = 0): this {
    matrixOf(this).m = matrixOf(this.rotate(degrees)).m;
    return this;
  }

  invertSelf(): this {
    matrixOf(this).m = matrixOf(this.inverse()).m;
    return this;
  }
}

idl(DOMMatrixReadOnly);
idl(DOMMatrix);

export function matrixInit(value: unknown): Array<number> {
  if (value instanceof DOMMatrixReadOnly)
    return [value.a, value.b, value.c, value.d, value.e, value.f];
  const init = (value ?? {}) as DOMMatrixInit;
  for (const [short, long] of [
    ["a", "m11"],
    ["b", "m12"],
    ["c", "m21"],
    ["d", "m22"],
    ["e", "m41"],
    ["f", "m42"],
  ] as const) {
    const first = init[short];
    const second = init[long];
    if (
      first != null &&
      second != null &&
      first !== second &&
      !(Number.isNaN(first) && Number.isNaN(second))
    )
      throw new TypeError(
        `Failed to execute 'setTransform' on 'CanvasRenderingContext2D': The '${short}' property should equal the '${long}' property.`,
      );
  }
  const m = fromInit(init);
  return [m[0], m[1], m[4], m[5], m[12], m[13]];
}
