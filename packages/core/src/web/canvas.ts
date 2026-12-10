import { commands, OP } from "./canvas-commands.ts";
import { registerHostType } from "./clone.ts";
import { DOMException } from "./events.ts";
import { Blob, blobBytes } from "./form-data.ts";
import {
  DOMMatrix,
  DOMMatrixReadOnly,
  DOMPoint,
  DOMPointReadOnly,
  DOMRect,
  DOMRectList,
  DOMRectReadOnly,
  matrixInit,
} from "./geometry.ts";

type Matrix = [number, number, number, number, number, number];
type Rgba = [number, number, number, number];
type Paint = CanvasGradient | CanvasPattern | { color: string; rgba: Rgba };

export type CanvasSource = {
  kind: "image" | "canvas";
  id: number;
  width: number;
  height: number;
};

export type SurfaceOwner = {
  fontBase: () => number;
  direction: () => "ltr" | "rtl";
  color: () => string;
};

type Resolver = (value: object) => CanvasSource | null | undefined;

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const parsedFonts = new Map<string, string>();
const DEFAULT_FONT = "10px sans-serif";
const COMPOSITES = [
  "source-over",
  "source-in",
  "source-out",
  "source-atop",
  "destination-over",
  "destination-in",
  "destination-out",
  "destination-atop",
  "lighter",
  "copy",
  "xor",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
];
const ALIGNS = ["start", "end", "left", "right", "center"];
const BASELINES = [
  "alphabetic",
  "top",
  "hanging",
  "middle",
  "ideographic",
  "bottom",
];
const CAPS = ["butt", "round", "square"];
const JOINS = ["miter", "round", "bevel"];
const QUALITIES = ["low", "medium", "high"];
const REPETITIONS = ["repeat", "repeat-x", "repeat-y", "no-repeat"];
const KERNINGS = new Set(["auto", "normal", "none"]);
const STRETCHES = new Set([
  "ultra-condensed",
  "extra-condensed",
  "condensed",
  "semi-condensed",
  "normal",
  "semi-expanded",
  "expanded",
  "extra-expanded",
  "ultra-expanded",
]);
const VARIANT_CAPS = new Set([
  "normal",
  "small-caps",
  "all-small-caps",
  "petite-caps",
  "all-petite-caps",
  "unicase",
  "titling-caps",
]);
const RENDERINGS = new Set([
  "auto",
  "optimizeSpeed",
  "optimizeLegibility",
  "geometricPrecision",
]);
const LENGTH_UNITS: Record<string, number> = {
  px: 1,
  pt: 4 / 3,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  rem: 16,
};
const SOURCE_TYPES =
  "(CSSImageValue or HTMLCanvasElement or HTMLImageElement or HTMLVideoElement or ImageBitmap or OffscreenCanvas or SVGImageElement or VideoFrame)";
const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const resolvers: Array<Resolver> = [];
const colors = new Map<string, Rgba | "current" | null>();
const releases =
  typeof FinalizationRegistry === "function"
    ? new FinalizationRegistry<[number, number]>(([code, id]) => {
        commands.push(code, id);
      })
    : null;

function track(owner: object, code: number, id: number): void {
  releases?.register(owner, [code, id], owner);
}

function prefix(method: string, type = "CanvasRenderingContext2D"): string {
  return `Failed to execute '${method}' on '${type}': `;
}

function isFiniteAll(values: Array<unknown>): boolean {
  return values.every((value) => Number.isFinite(Number(value)));
}

function nonFinite(method: string, type?: string): TypeError {
  return new TypeError(
    `${prefix(method, type)}The provided double value is non-finite.`,
  );
}

function multiply(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [A, B, C, D, E, F] = right;
  return [
    a * A + c * B,
    b * A + d * B,
    a * C + c * D,
    b * C + d * D,
    a * E + c * F + e,
    b * E + d * F + f,
  ];
}

function toLong(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.trunc(number);
}

function toUnsigned(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.trunc(number));
}

export function encodeBase64(bytes: Uint8Array): string {
  let out = "";
  let index = 0;
  for (; index + 2 < bytes.length; index += 3) {
    const value =
      ((bytes[index] ?? 0) << 16) |
      ((bytes[index + 1] ?? 0) << 8) |
      (bytes[index + 2] ?? 0);
    out +=
      BASE64.charAt(value >> 18) +
      BASE64.charAt((value >> 12) & 63) +
      BASE64.charAt((value >> 6) & 63) +
      BASE64.charAt(value & 63);
  }
  const rest = bytes.length - index;
  if (rest === 1) {
    const value = (bytes[index] ?? 0) << 16;
    out += `${BASE64.charAt(value >> 18)}${BASE64.charAt((value >> 12) & 63)}==`;
  } else if (rest === 2) {
    const value = ((bytes[index] ?? 0) << 16) | ((bytes[index + 1] ?? 0) << 8);
    out += `${BASE64.charAt(value >> 18)}${BASE64.charAt((value >> 12) & 63)}${BASE64.charAt((value >> 6) & 63)}=`;
  }
  return out;
}

export function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replaceAll(/[^\w+/\-]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let length = 0;
  let buffer = 0;
  let bits = 0;
  for (const character of clean) {
    let value = BASE64.indexOf(character);
    if (character === "-") value = 62;
    else if (character === "_") value = 63;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits < 8) continue;

    bits -= 8;
    out[length++] = (buffer >> bits) & 0xff;
  }
  return out.slice(0, length);
}

export function dataURLBytes(url: string): Uint8Array<ArrayBuffer> | null {
  const comma = url.indexOf(",");
  if (comma === -1 || !url.startsWith("data:")) return null;
  const header = url.slice(5, comma);
  const body = url.slice(comma + 1);
  if (header.endsWith(";base64")) return decodeBase64(body);
  return new TextEncoder().encode(decodeURIComponent(body));
}

export function parseColor(text: string): Rgba | "current" | null {
  const cached = colors.get(text);
  if (cached !== undefined) return cached;
  const values = commands.numbers(OP.parseColor, [commands.string(text)]);
  const parsed =
    values[0] === 1
      ? ([
          values[1] ?? 0,
          values[2] ?? 0,
          values[3] ?? 0,
          values[4] ?? 1,
        ] as Rgba)
      : values[0] === 2
        ? "current"
        : null;
  if (colors.size > 1024) colors.clear();
  colors.set(text, parsed);
  return parsed;
}

function serializeColor([r, g, b, a]: Rgba): string {
  const channel = (value: number): number => Math.round(value * 255);
  const level = Math.round(a * 255);
  if (level >= 255)
    return `#${[r, g, b]
      .map((value) => channel(value).toString(16).padStart(2, "0"))
      .join("")}`;
  const short = Number((level / 255).toFixed(2));
  const alpha =
    Math.round(short * 255) === level
      ? short
      : Number((level / 255).toFixed(3));
  return `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${alpha})`;
}

function resolveColor(text: string, owner: SurfaceOwner | null): Rgba | null {
  const parsed = parseColor(text);
  if (parsed !== "current") return parsed;
  const inherited = owner?.color() ?? "black";
  const resolved = parseColor(inherited);
  return resolved === "current" || resolved == null ? [0, 0, 0, 1] : resolved;
}

export function addImageSource(resolver: Resolver): void {
  resolvers.push(resolver);
}

function resolveSource(
  value: unknown,
  method: string,
  type?: string,
): CanvasSource | null {
  if (typeof value === "object" && value !== null) {
    for (const resolver of resolvers) {
      const found = resolver(value);
      if (found === undefined) continue;
      if (found != null && (found.width === 0 || found.height === 0))
        throw new DOMException(
          `${prefix(method, type)}The image argument is a canvas element with a width or height of 0.`,
          "InvalidStateError",
        );
      return found;
    }
  }
  throw new TypeError(
    `${prefix(method, type)}The provided value is not of type '${SOURCE_TYPES}'.`,
  );
}

export class Surface {
  id = 0;
  width: number;
  height: number;
  context: BaseContext | null = null;
  element: object | null = null;
  readonly owner: SurfaceOwner | null;
  readonly isLive: boolean;

  constructor(
    width: number,
    height: number,
    owner: SurfaceOwner | null = null,
    id = 0,
  ) {
    this.width = width;
    this.height = height;
    this.owner = owner;
    this.id = id;
    this.isLive = id !== 0;
  }

  ensure(): number {
    if (this.id === 0) {
      this.id = commands.numbers(OP.create, [this.width, this.height])[0] ?? 0;
      if (!this.isLive) track(this, OP.destroy, this.id);
    }
    return this.id;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.id !== 0) {
      commands.target(this.id);
      commands.push(OP.resize, this.id, width, height);
    }
    this.context?.resetState();
  }

  source(): CanvasSource {
    return {
      kind: "canvas",
      id: this.ensure(),
      width: this.width,
      height: this.height,
    };
  }

  encode(type: unknown, quality: unknown): Uint8Array | null {
    if (this.width === 0 || this.height === 0) return null;
    commands.target(this.ensure());
    const isJPEG = String(type).toLowerCase() === "image/jpeg";
    const level = typeof quality === "number" ? quality : -1;
    return commands.query(OP.encode, [isJPEG ? 1 : 0, level]);
  }

  dataURL(type: unknown, quality: unknown): string {
    const bytes = this.encode(type, quality);
    if (bytes == null) return "data:,";
    const mime =
      String(type).toLowerCase() === "image/jpeg" ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${encodeBase64(bytes)}`;
  }

  blob(type: unknown, quality: unknown): Blob | null {
    const bytes = this.encode(type, quality);
    if (bytes == null) return null;
    const mime =
      String(type).toLowerCase() === "image/jpeg" ? "image/jpeg" : "image/png";
    return new Blob([bytes], { type: mime });
  }
}

export class TextMetrics {
  readonly width: number;
  readonly actualBoundingBoxLeft: number;
  readonly actualBoundingBoxRight: number;
  readonly fontBoundingBoxAscent: number;
  readonly fontBoundingBoxDescent: number;
  readonly actualBoundingBoxAscent: number;
  readonly actualBoundingBoxDescent: number;
  readonly emHeightAscent: number;
  readonly emHeightDescent: number;
  readonly hangingBaseline: number;
  readonly alphabeticBaseline: number;
  readonly ideographicBaseline: number;

  constructor(values: Array<number>) {
    const [
      width = 0,
      left = 0,
      right = 0,
      fontAscent = 0,
      fontDescent = 0,
      actualAscent = 0,
      actualDescent = 0,
      emAscent = 0,
      emDescent = 0,
      hanging = 0,
      alphabetic = 0,
      ideographic = 0,
    ] = values;
    this.width = width;
    this.actualBoundingBoxLeft = left;
    this.actualBoundingBoxRight = right;
    this.fontBoundingBoxAscent = fontAscent;
    this.fontBoundingBoxDescent = fontDescent;
    this.actualBoundingBoxAscent = actualAscent;
    this.actualBoundingBoxDescent = actualDescent;
    this.emHeightAscent = emAscent;
    this.emHeightDescent = emDescent;
    this.hangingBaseline = hanging;
    this.alphabeticBaseline = alphabetic;
    this.ideographicBaseline = ideographic;
  }
}

export class ImageData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  readonly colorSpace = "srgb";
  readonly pixelFormat = "rgba-unorm8";

  constructor(
    first: number | Uint8ClampedArray<ArrayBuffer>,
    second: number,
    third?: number | object,
  ) {
    const label = prefix("constructor", "ImageData").replace(
      "execute 'constructor' on",
      "construct",
    );
    if (first instanceof Uint8ClampedArray) {
      if (first.length === 0)
        throw new DOMException(
          `${label}The input data has zero elements.`,
          "InvalidStateError",
        );
      if (first.length % 4 !== 0)
        throw new DOMException(
          `${label}The input data length is not a multiple of 4.`,
          "InvalidStateError",
        );
      const width = toUnsigned(second);
      if (width === 0)
        throw new DOMException(
          `${label}The source width is zero or not a number.`,
          "IndexSizeError",
        );
      if ((first.length / 4) % width !== 0)
        throw new DOMException(
          `${label}The input data length is not a multiple of (4 * width).`,
          "IndexSizeError",
        );
      const rows = first.length / 4 / width;
      if (typeof third === "number" && toUnsigned(third) !== rows)
        throw new DOMException(
          `${label}The input data length is not equal to (4 * width * height).`,
          "IndexSizeError",
        );
      this.width = width;
      this.height = rows;
      this.data = first;
      return;
    }
    const width = toUnsigned(first);
    if (width === 0)
      throw new DOMException(
        `${label}The source width is zero or not a number.`,
        "IndexSizeError",
      );
    const height = toUnsigned(second);
    if (height === 0)
      throw new DOMException(
        `${label}The source height is zero or not a number.`,
        "IndexSizeError",
      );
    if (width * height * 4 > 2 ** 31 - 1)
      throw new RangeError(`${label}Out of memory at ImageData creation.`);
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

export class CanvasGradient {
  private readonly head: Array<number>;
  private readonly stops: Array<[number, Rgba]> = [];
  version = 0;

  constructor(head: Array<number>) {
    this.head = head;
  }

  addColorStop(offset: number, color: string): void {
    const at = offset;
    if (!Number.isFinite(at))
      throw new TypeError(
        `${prefix("addColorStop", "CanvasGradient")}The provided double value is non-finite.`,
      );
    if (at < 0 || at > 1)
      throw new DOMException(
        `${prefix("addColorStop", "CanvasGradient")}The provided value (${at}) is outside the range (0.0, 1.0).`,
        "IndexSizeError",
      );
    const parsed = parseColor(color);
    if (parsed == null)
      throw new DOMException(
        `${prefix("addColorStop", "CanvasGradient")}The value provided ('${color}') could not be parsed as a color.`,
        "SyntaxError",
      );
    const rgba: Rgba = parsed === "current" ? [0, 0, 0, 1] : parsed;
    let index = this.stops.length;
    while (index > 0 && (this.stops[index - 1]?.[0] ?? 0) > at) index--;
    this.stops.splice(index, 0, [at, rgba]);
    this.version++;
  }

  encode(): Array<number> {
    const out = [...this.head, this.stops.length];
    for (const [offset, rgba] of this.stops) out.push(offset, ...rgba);
    return out;
  }
}

export class CanvasPattern {
  readonly image: number;
  readonly repetition: number;
  matrix: Matrix = [...IDENTITY];
  version = 0;

  constructor(image: number, repetition: number) {
    this.image = image;
    this.repetition = repetition;
    track(this, OP.release, image);
  }

  setTransform(transform: unknown = {}): void {
    const values = matrixInit(transform) as Matrix;
    if (!isFiniteAll(values)) return;
    this.matrix = values;
    this.version++;
  }

  encode(): Array<number> {
    return [4, this.image, this.repetition, ...this.matrix];
  }
}

export class ImageBitmap {
  private bitmap: { id: number; width: number; height: number } | null;

  constructor(id: number, width: number, height: number) {
    this.bitmap = { id, width, height };
    track(this, OP.release, id);
  }

  get width(): number {
    return this.bitmap?.width ?? 0;
  }

  get height(): number {
    return this.bitmap?.height ?? 0;
  }

  get handle(): CanvasSource | null {
    return this.bitmap == null ? null : { kind: "image", ...this.bitmap };
  }

  detach(): Array<number> {
    const { bitmap } = this;
    if (bitmap == null) return [];
    releases?.unregister(this);
    this.bitmap = null;
    return [bitmap.id, bitmap.width, bitmap.height];
  }

  close(): void {
    const { bitmap } = this;
    if (bitmap == null) return;
    this.bitmap = null;
    commands.push(OP.release, bitmap.id);
  }
}

type PathPart =
  | { code: number; args: Array<number>; text?: undefined; path?: undefined }
  | { code: number; args: Array<number>; text: string; path?: undefined }
  | { code: 0; args: Matrix; path: Array<PathPart>; text?: undefined };

function checkRadius(method: string, radius: number, type: string): void {
  if (radius < 0)
    throw new DOMException(
      `${prefix(method, type)}The radius provided (${radius}) is negative.`,
      "IndexSizeError",
    );
}

function radiusList(radii: unknown): Array<unknown> {
  if (radii == null) return [0];
  if (
    typeof radii === "object" &&
    typeof Reflect.get(radii, Symbol.iterator) === "function"
  )
    return [...(radii as Iterable<unknown>)];
  return [radii];
}

function radiusPair(radius: unknown, type: string): [number, number] | null {
  const pair: [number, number] =
    typeof radius === "object" && radius !== null
      ? [
          Number(Reflect.get(radius, "x") ?? 0),
          Number(Reflect.get(radius, "y") ?? 0),
        ]
      : [Number(radius), Number(radius)];
  if (!isFiniteAll(pair)) return null;
  const negative = pair.find((value) => value < 0);
  if (negative != null)
    throw new RangeError(
      `${prefix("roundRect", type)}Radius value ${negative} is negative.`,
    );
  return pair;
}

function cornerRadii(radii: unknown, type: string): Array<number> | null {
  const list = radiusList(radii);
  if (list.length === 0 || list.length > 4)
    throw new RangeError(
      `${prefix("roundRect", type)}${list.length} radii provided. Between one and four radii are necessary.`,
    );
  const corners: Array<[number, number]> = [];
  for (const radius of list) {
    const pair = radiusPair(radius, type);
    if (pair == null) return null;
    corners.push(pair);
  }
  const [a, b = a, c = a, d = b] = corners as [
    [number, number],
    ...Array<[number, number]>,
  ];
  const orders: Record<number, Array<[number, number]>> = {
    2: [a, b, a, b],
    3: [a, b, c, b],
  };
  return (orders[corners.length] ?? [a, b, c, d]).flat();
}

class PathBuilder {
  protected type = "Path2D";

  protected emit(code: number, args: Array<number>, text?: string): void {
    this.record({ code, args, text });
  }

  protected record(_part: PathPart): void {}

  moveTo(x: number, y: number): void {
    const args = [x, y];
    if (isFiniteAll(args)) this.emit(OP.move, args);
  }

  lineTo(x: number, y: number): void {
    const args = [x, y];
    if (isFiniteAll(args)) this.emit(OP.line, args);
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    const args = [cpx, cpy, x, y].map(Number);
    if (isFiniteAll(args)) this.emit(OP.quad, args);
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void {
    const args = [cp1x, cp1y, cp2x, cp2y, x, y].map(Number);
    if (isFiniteAll(args)) this.emit(OP.cubic, args);
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    const args = [x1, y1, x2, y2, radius].map(Number);
    if (!isFiniteAll(args)) return;
    checkRadius("arcTo", args[4] ?? 0, this.type);
    this.emit(OP.arcTo, args);
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    isCounterclockwise = false,
  ): void {
    const args = [x, y, radius, startAngle, endAngle].map(Number);
    if (!isFiniteAll(args)) return;
    checkRadius("arc", args[2] ?? 0, this.type);
    this.emit(OP.arc, [...args, isCounterclockwise ? 1 : 0]);
  }

  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
    isCounterclockwise = false,
  ): void {
    const args = [x, y, radiusX, radiusY, rotation, startAngle, endAngle].map(
      Number,
    );
    if (!isFiniteAll(args)) return;
    if ((args[2] ?? 0) < 0)
      throw new DOMException(
        `${prefix("ellipse", this.type)}The major-axis radius provided (${args[2]}) is negative.`,
        "IndexSizeError",
      );
    if ((args[3] ?? 0) < 0)
      throw new DOMException(
        `${prefix("ellipse", this.type)}The minor-axis radius provided (${args[3]}) is negative.`,
        "IndexSizeError",
      );
    this.emit(OP.ellipse, [...args, isCounterclockwise ? 1 : 0]);
  }

  rect(x: number, y: number, width: number, height: number): void {
    const args = [x, y, width, height].map(Number);
    if (isFiniteAll(args)) this.emit(OP.rect, args);
  }

  roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radii?: unknown,
  ): void {
    const args = [x, y, width, height].map(Number);
    const corners = cornerRadii(radii, this.type);
    if (corners == null || !isFiniteAll(args)) return;
    this.emit(OP.roundRect, [...args, ...corners]);
  }

  closePath(): void {
    this.emit(OP.close, []);
  }
}

export class Path2D extends PathBuilder {
  parts: Array<PathPart> = [];

  constructor(path?: Path2D | string) {
    super();
    if (path instanceof Path2D) this.parts = [...path.parts];
    else if (path != null)
      this.parts.push({ code: OP.pathData, args: [], text: path });
  }

  protected override record(part: PathPart): void {
    this.parts.push(part);
  }

  addPath(path: Path2D, transform?: unknown): void {
    if (!(path instanceof Path2D))
      throw new TypeError(
        `${prefix("addPath", "Path2D")}parameter 1 is not of type 'Path2D'.`,
      );
    const matrix = matrixInit(transform ?? {}) as Matrix;
    if (!isFiniteAll(matrix)) return;
    this.parts.push({ code: 0, args: matrix, path: [...path.parts] });
  }
}

function replay(parts: Array<PathPart>, transform: Matrix): void {
  for (const part of parts) {
    if (part.path != null) {
      const nested = multiply(transform, part.args);
      commands.push(OP.pathMatrix, ...nested);
      replay(part.path, nested);
      commands.push(OP.pathMatrix, ...transform);
    } else if (part.text != null)
      commands.push(part.code, commands.string(part.text));
    else commands.push(part.code, ...part.args);
  }
}

type State = {
  fill: Paint;
  stroke: Paint;
  fillVersion: number;
  strokeVersion: number;
  alpha: number;
  composite: string;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  miterLimit: number;
  dash: Array<number>;
  dashOffset: number;
  shadowX: number;
  shadowY: number;
  shadowBlur: number;
  shadowColor: string;
  shadowRgba: Rgba;
  font: string;
  fontSize: number;
  align: string;
  baseline: string;
  direction: string;
  letterSpacing: string;
  wordSpacing: string;
  kerning: string;
  stretch: string;
  variantCaps: string;
  rendering: string;
  smoothing: boolean;
  quality: string;
  filter: string;
  transform: Matrix;
};

function fillRule(value: unknown): number {
  return value === "evenodd" ? 1 : 0;
}

function defaults(): State {
  return {
    fill: { color: "#000000", rgba: [0, 0, 0, 1] },
    stroke: { color: "#000000", rgba: [0, 0, 0, 1] },
    fillVersion: 0,
    strokeVersion: 0,
    alpha: 1,
    composite: "source-over",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    dash: [],
    dashOffset: 0,
    shadowX: 0,
    shadowY: 0,
    shadowBlur: 0,
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowRgba: [0, 0, 0, 0],
    font: DEFAULT_FONT,
    fontSize: 10,
    align: "start",
    baseline: "alphabetic",
    direction: "inherit",
    letterSpacing: "0px",
    wordSpacing: "0px",
    kerning: "auto",
    stretch: "normal",
    variantCaps: "normal",
    rendering: "auto",
    smoothing: true,
    quality: "low",
    filter: "none",
    transform: [...IDENTITY],
  };
}

export class BaseContext extends PathBuilder {
  private state = defaults();

  private stack: Array<State> = [];

  private readonly settings: Record<string, unknown>;

  protected readonly surface: Surface;

  constructor(
    surface: Surface,
    settings: Record<string, unknown>,
    type: string,
  ) {
    super();
    this.surface = surface;
    this.type = type;
    this.settings = settings;
  }

  private begin(): void {
    commands.target(this.surface.ensure());
  }

  private setMatrix(matrix: Matrix): void {
    if (!isFiniteAll(matrix)) return;
    this.state.transform = matrix;
    this.emit(OP.transform, matrix);
  }

  private paintOf(value: unknown): Paint | null {
    if (value instanceof CanvasGradient || value instanceof CanvasPattern)
      return value;
    const rgba = resolveColor(String(value), this.surface.owner);
    return rgba == null ? null : { color: serializeColor(rgba), rgba };
  }

  private sendPaint(which: 0 | 1, paint: Paint): number {
    this.begin();
    if (paint instanceof CanvasGradient || paint instanceof CanvasPattern) {
      commands.push(OP.style, which, ...paint.encode());
      return paint.version;
    }
    commands.push(OP.style, which, 0, ...paint.rgba);
    return 0;
  }

  private syncPaint(which: 0 | 1): void {
    const paint = which === 0 ? this.state.fill : this.state.stroke;
    if (!(paint instanceof CanvasGradient || paint instanceof CanvasPattern))
      return;
    const sent =
      which === 0 ? this.state.fillVersion : this.state.strokeVersion;
    if (paint.version === sent) return;
    const version = this.sendPaint(which, paint);
    if (which === 0) this.state.fillVersion = version;
    else this.state.strokeVersion = version;
  }

  private sendShadow(): void {
    const { shadowX, shadowY, shadowBlur, shadowRgba } = this.state;
    this.emit(OP.shadow, [shadowX, shadowY, shadowBlur, ...shadowRgba]);
  }

  private sendSmoothing(): void {
    this.emit(OP.smoothing, [
      this.state.smoothing ? 1 : 0,
      QUALITIES.indexOf(this.state.quality),
    ]);
  }

  private spacing(text: string): number | null {
    const match = /^(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(
      text.trim(),
    );
    if (match == null) return null;
    const value = Number(match[1]);
    const unit = (match[2] ?? "").toLowerCase();
    if (unit === "" && value !== 0) return null;
    if (unit === "em") return value * this.state.fontSize;
    if (unit === "") return 0;
    const factor = LENGTH_UNITS[unit];
    return factor == null ? null : value * factor;
  }

  private sendText(): void {
    const { align, baseline, letterSpacing, wordSpacing, kerning } = this.state;
    this.emit(OP.text, [
      ALIGNS.indexOf(align),
      BASELINES.indexOf(baseline),
      this.isRTL() ? 1 : 0,
      this.spacing(letterSpacing) ?? 0,
      this.spacing(wordSpacing) ?? 0,
      kerning === "none" ? 1 : 0,
    ]);
  }

  private isRTL(): boolean {
    const { direction } = this.state;
    if (direction === "inherit")
      return this.surface.owner?.direction() === "rtl";
    return direction === "rtl";
  }

  private withPath(path: unknown): number {
    if (!(path instanceof Path2D)) return 0;
    this.begin();
    commands.push(OP.scratch);
    replay(path.parts, IDENTITY);
    commands.push(OP.scratchEnd);
    return 1;
  }

  private text(
    code: number,
    text: unknown,
    x: number,
    y: number,
    maxWidth?: number,
  ): void {
    const point = [x, y];
    if (!isFiniteAll(point)) return;
    const limit = maxWidth ?? NaN;
    if (maxWidth !== undefined && !Number.isFinite(limit)) return;
    this.syncPaint(code === OP.fillText ? 0 : 1);
    this.begin();
    commands.push(code, commands.string(String(text)), ...point, limit);
  }

  protected override emit(code: number, args: Array<number>): void {
    this.begin();
    commands.push(code, ...args);
  }

  resetState(): void {
    this.state = defaults();
    this.stack = [];
  }

  getContextAttributes(): Record<string, unknown> {
    return {
      alpha: this.settings.alpha !== false,
      colorSpace: "srgb",
      desynchronized: this.settings.desynchronized === true,
      willReadFrequently: this.settings.willReadFrequently === true,
    };
  }

  isContextLost(): boolean {
    return false;
  }

  save(): void {
    this.stack.push({ ...this.state, dash: [...this.state.dash] });
    this.emit(OP.save, []);
  }

  restore(): void {
    const previous = this.stack.pop();
    if (previous == null) return;
    this.state = previous;
    this.emit(OP.restore, []);
  }

  reset(): void {
    this.resetState();
    this.emit(OP.reset, []);
  }

  scale(x: number, y: number): void {
    this.setMatrix(multiply(this.state.transform, [x, 0, 0, y, 0, 0]));
  }

  rotate(angle: number): void {
    if (!Number.isFinite(angle)) return;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.setMatrix(multiply(this.state.transform, [cos, sin, -sin, cos, 0, 0]));
  }

  translate(x: number, y: number): void {
    this.setMatrix(multiply(this.state.transform, [1, 0, 0, 1, x, y]));
  }

  transform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void {
    const values = [a, b, c, d, e, f].map(Number) as Matrix;
    if (!isFiniteAll(values)) return;
    this.setMatrix(multiply(this.state.transform, values));
  }

  setTransform(
    a?: number | object,
    b?: number,
    c?: number,
    d?: number,
    e?: number,
    f?: number,
  ): void {
    if (typeof a === "object" || a === undefined) {
      this.setMatrix(matrixInit(a ?? {}) as Matrix);
      return;
    }
    this.setMatrix([a, b, c, d, e, f].map(Number) as Matrix);
  }

  getTransform(): DOMMatrix {
    return new DOMMatrix(this.state.transform);
  }

  resetTransform(): void {
    this.setMatrix([...IDENTITY]);
  }

  get globalAlpha(): number {
    return this.state.alpha;
  }

  set globalAlpha(value: number) {
    const alpha = value;
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) return;
    this.state.alpha = alpha;
    this.emit(OP.alpha, [alpha]);
  }

  get globalCompositeOperation(): string {
    return this.state.composite;
  }

  set globalCompositeOperation(value: string) {
    const index = COMPOSITES.indexOf(value);
    if (index === -1) return;
    this.state.composite = value;
    this.emit(OP.composite, [index]);
  }

  get fillStyle(): string | CanvasGradient | CanvasPattern {
    const { fill } = this.state;
    return "color" in fill ? fill.color : fill;
  }

  set fillStyle(value: unknown) {
    const paint = this.paintOf(value);
    if (paint == null) return;
    this.state.fill = paint;
    this.state.fillVersion = this.sendPaint(0, paint);
  }

  get strokeStyle(): string | CanvasGradient | CanvasPattern {
    const { stroke } = this.state;
    return "color" in stroke ? stroke.color : stroke;
  }

  set strokeStyle(value: unknown) {
    const paint = this.paintOf(value);
    if (paint == null) return;
    this.state.stroke = paint;
    this.state.strokeVersion = this.sendPaint(1, paint);
  }

  get lineWidth(): number {
    return this.state.lineWidth;
  }

  set lineWidth(value: number) {
    const width = value;
    if (!Number.isFinite(width) || width <= 0) return;
    this.state.lineWidth = width;
    this.emit(OP.lineWidth, [width]);
  }

  get lineCap(): string {
    return this.state.lineCap;
  }

  set lineCap(value: string) {
    const index = CAPS.indexOf(value);
    if (index === -1) return;
    this.state.lineCap = value;
    this.emit(OP.lineCap, [index]);
  }

  get lineJoin(): string {
    return this.state.lineJoin;
  }

  set lineJoin(value: string) {
    const index = JOINS.indexOf(value);
    if (index === -1) return;
    this.state.lineJoin = value;
    this.emit(OP.lineJoin, [index]);
  }

  get miterLimit(): number {
    return this.state.miterLimit;
  }

  set miterLimit(value: number) {
    const limit = value;
    if (!Number.isFinite(limit) || limit <= 0) return;
    this.state.miterLimit = limit;
    this.emit(OP.miter, [limit]);
  }

  setLineDash(segments: Iterable<number>): void {
    const values = [...segments].map(Number);
    if (!isFiniteAll(values) || values.some((value) => value < 0)) return;
    const dash = values.length % 2 === 1 ? [...values, ...values] : values;
    this.state.dash = dash;
    this.emit(OP.dash, [dash.length, ...dash]);
  }

  getLineDash(): Array<number> {
    return [...this.state.dash];
  }

  get lineDashOffset(): number {
    return this.state.dashOffset;
  }

  set lineDashOffset(value: number) {
    const offset = value;
    if (!Number.isFinite(offset)) return;
    this.state.dashOffset = offset;
    this.emit(OP.dashOffset, [offset]);
  }

  get shadowOffsetX(): number {
    return this.state.shadowX;
  }

  set shadowOffsetX(value: number) {
    if (!Number.isFinite(value)) return;
    this.state.shadowX = value;
    this.sendShadow();
  }

  get shadowOffsetY(): number {
    return this.state.shadowY;
  }

  set shadowOffsetY(value: number) {
    if (!Number.isFinite(value)) return;
    this.state.shadowY = value;
    this.sendShadow();
  }

  get shadowBlur(): number {
    return this.state.shadowBlur;
  }

  set shadowBlur(value: number) {
    const blur = value;
    if (!Number.isFinite(blur) || blur < 0) return;
    this.state.shadowBlur = blur;
    this.sendShadow();
  }

  get shadowColor(): string {
    return this.state.shadowColor;
  }

  set shadowColor(value: string) {
    const rgba = resolveColor(value, this.surface.owner);
    if (rgba == null) return;
    this.state.shadowRgba = rgba;
    this.state.shadowColor = serializeColor(rgba);
    this.sendShadow();
  }

  get filter(): string {
    return this.state.filter;
  }

  set filter(value: string) {
    const text = value;
    if (
      text === this.state.filter ||
      commands.query(OP.parseFilter, [commands.string(text)])[0] !== 1
    )
      return;
    this.state.filter = text;
    this.begin();
    commands.push(OP.filter, commands.string(text));
  }

  get imageSmoothingEnabled(): boolean {
    return this.state.smoothing;
  }

  set imageSmoothingEnabled(value: boolean) {
    this.state.smoothing = value;
    this.sendSmoothing();
  }

  get imageSmoothingQuality(): string {
    return this.state.quality;
  }

  set imageSmoothingQuality(value: string) {
    if (!QUALITIES.includes(value)) return;
    this.state.quality = value;
    this.sendSmoothing();
  }

  get font(): string {
    return this.state.font;
  }

  set font(value: string) {
    const base = this.surface.owner?.fontBase() ?? 10;
    const key = `${base} ${value}`;
    let serialized = parsedFonts.get(key);
    if (serialized == null) {
      serialized = new TextDecoder().decode(
        commands.query(OP.parseFont, [commands.string(value), base]),
      );
      if (parsedFonts.size >= 256) parsedFonts.clear();
      parsedFonts.set(key, serialized);
    }
    if (serialized === "") return;
    this.state.font = serialized;
    this.state.fontSize = Number(/([\d.]+)px/.exec(serialized)?.[1] ?? 10);
    this.begin();
    commands.push(OP.font, commands.string(serialized), base);
    this.sendText();
  }

  get textAlign(): string {
    return this.state.align;
  }

  set textAlign(value: string) {
    if (!ALIGNS.includes(value)) return;
    this.state.align = value;
    this.sendText();
  }

  get textBaseline(): string {
    return this.state.baseline;
  }

  set textBaseline(value: string) {
    if (!BASELINES.includes(value)) return;
    this.state.baseline = value;
    this.sendText();
  }

  get direction(): string {
    return this.state.direction;
  }

  set direction(value: string) {
    if (!["ltr", "rtl", "inherit"].includes(value)) return;
    this.state.direction = value;
    this.sendText();
  }

  get letterSpacing(): string {
    return this.state.letterSpacing;
  }

  set letterSpacing(value: string) {
    const text = value.trim();
    if (this.spacing(text) == null) return;
    this.state.letterSpacing = text;
    this.sendText();
  }

  get wordSpacing(): string {
    return this.state.wordSpacing;
  }

  set wordSpacing(value: string) {
    const text = value.trim();
    if (this.spacing(text) == null) return;
    this.state.wordSpacing = text;
    this.sendText();
  }

  get fontKerning(): string {
    return this.state.kerning;
  }

  set fontKerning(value: string) {
    if (!KERNINGS.has(value)) return;
    this.state.kerning = value;
    this.sendText();
  }

  get fontStretch(): string {
    return this.state.stretch;
  }

  set fontStretch(value: string) {
    if (STRETCHES.has(value)) this.state.stretch = value;
  }

  get fontVariantCaps(): string {
    return this.state.variantCaps;
  }

  set fontVariantCaps(value: string) {
    if (VARIANT_CAPS.has(value)) this.state.variantCaps = value;
  }

  get textRendering(): string {
    return this.state.rendering;
  }

  set textRendering(value: string) {
    if (RENDERINGS.has(value)) this.state.rendering = value;
  }

  createLinearGradient(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): CanvasGradient {
    const values = [x0, y0, x1, y1].map(Number);
    if (!isFiniteAll(values))
      throw nonFinite("createLinearGradient", this.type);
    return new CanvasGradient([1, ...values]);
  }

  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradient {
    const values = [x0, y0, r0, x1, y1, r1].map(Number);
    if (!isFiniteAll(values))
      throw nonFinite("createRadialGradient", this.type);
    if ((values[2] ?? 0) < 0 || (values[5] ?? 0) < 0)
      throw new DOMException(
        `${prefix("createRadialGradient", this.type)}The ${(values[2] ?? 0) < 0 ? "r0" : "r1"} provided is less than 0.`,
        "IndexSizeError",
      );
    return new CanvasGradient([2, ...values]);
  }

  createConicGradient(
    startAngle: number,
    x: number,
    y: number,
  ): CanvasGradient {
    const values = [startAngle, x, y].map(Number);
    if (!isFiniteAll(values)) throw nonFinite("createConicGradient", this.type);
    return new CanvasGradient([3, ...values]);
  }

  createPattern(
    image: unknown,
    repetition: string | null,
  ): CanvasPattern | null {
    const source = resolveSource(image, "createPattern", this.type);
    const mode =
      repetition == null || repetition === "" ? "repeat" : repetition;
    const index = REPETITIONS.indexOf(mode);
    if (index === -1)
      throw new DOMException(
        `${prefix("createPattern", this.type)}The provided type ('${mode}') is not one of 'repeat', 'no-repeat', 'repeat-x', or 'repeat-y'.`,
        "SyntaxError",
      );
    if (source == null) return null;
    const id = snapshotOf(source, [
      0,
      0,
      source.width,
      source.height,
      source.width,
      source.height,
      0,
      1,
    ]);
    return id === 0 ? null : new CanvasPattern(id, index);
  }

  beginPath(): void {
    this.emit(OP.begin, []);
  }

  fill(path?: unknown, rule?: unknown): void {
    const isPath = path instanceof Path2D;
    const source = this.withPath(path);
    this.syncPaint(0);
    this.emit(OP.fill, [fillRule(isPath ? rule : path), source]);
  }

  stroke(path?: unknown): void {
    const source = this.withPath(path);
    this.syncPaint(1);
    this.emit(OP.stroke, [source]);
  }

  clip(path?: unknown, rule?: unknown): void {
    const isPath = path instanceof Path2D;
    const source = this.withPath(path);
    this.emit(OP.clip, [fillRule(isPath ? rule : path), source]);
  }

  isPointInPath(...args: Array<unknown>): boolean {
    const isPath = args[0] instanceof Path2D;
    const source = this.withPath(args[0]);
    const [x, y, rule] = isPath ? args.slice(1) : args;
    const point = [Number(x), Number(y)];
    if (!isFiniteAll(point)) return false;
    this.begin();
    return (
      commands.query(OP.inPath, [...point, fillRule(rule), source])[0] === 1
    );
  }

  isPointInStroke(...args: Array<unknown>): boolean {
    const isPath = args[0] instanceof Path2D;
    const source = this.withPath(args[0]);
    const [x, y] = isPath ? args.slice(1) : args;
    const point = [Number(x), Number(y)];
    if (!isFiniteAll(point)) return false;
    this.begin();
    return commands.query(OP.inStroke, [...point, source])[0] === 1;
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    const args = [x, y, width, height].map(Number);
    if (!isFiniteAll(args)) return;
    this.syncPaint(0);
    this.emit(OP.fillRect, args);
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    const args = [x, y, width, height].map(Number);
    if (!isFiniteAll(args)) return;
    this.syncPaint(1);
    this.emit(OP.strokeRect, args);
  }

  clearRect(x: number, y: number, width: number, height: number): void {
    const args = [x, y, width, height].map(Number);
    if (isFiniteAll(args)) this.emit(OP.clearRect, args);
  }

  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    this.text(OP.fillText, text, x, y, maxWidth);
  }

  strokeText(text: string, x: number, y: number, maxWidth?: number): void {
    this.text(OP.strokeText, text, x, y, maxWidth);
  }

  measureText(text: string): TextMetrics {
    this.begin();
    return new TextMetrics(
      commands.numbers(OP.measure, [commands.string(text)]),
    );
  }

  drawImage(image: unknown, ...values: Array<number>): void {
    if (![2, 4, 8].includes(values.length))
      throw new TypeError(
        `${prefix("drawImage", this.type)}Valid arities are: [3, 5, 9], but ${values.length + 1} arguments provided.`,
      );
    const source = resolveSource(image, "drawImage", this.type);
    if (source == null) return;
    const numbers = values.map(Number);
    if (!isFiniteAll(numbers)) return;
    let [sx, sy, sw, sh] = [0, 0, source.width, source.height];
    let [dx = 0, dy = 0, dw = source.width, dh = source.height] = numbers;
    if (numbers.length === 8)
      [sx = 0, sy = 0, sw = 0, sh = 0, dx = 0, dy = 0, dw = 0, dh = 0] =
        numbers;
    if (sw < 0) [sx, sw] = [sx + sw, -sw];
    if (sh < 0) [sy, sh] = [sy + sh, -sh];
    if (dw < 0) [dx, dw] = [dx + dw, -dw];
    if (dh < 0) [dy, dh] = [dy + dh, -dh];
    if (sw === 0 || sh === 0 || dw === 0 || dh === 0) return;
    this.emit(source.kind === "image" ? OP.drawImage : OP.drawCanvas, [
      source.id,
      sx,
      sy,
      sw,
      sh,
      dx,
      dy,
      dw,
      dh,
    ]);
  }

  createImageData(first: number | ImageData, height?: number): ImageData {
    if (first instanceof ImageData)
      return new ImageData(first.width, first.height);
    const width = Math.abs(toLong(first));
    const rows = Math.abs(toLong(height));
    if (width === 0 || rows === 0)
      throw new DOMException(
        `${prefix("createImageData", this.type)}The source ${width === 0 ? "width" : "height"} is 0.`,
        "IndexSizeError",
      );
    return new ImageData(width, rows);
  }

  getImageData(sx: number, sy: number, sw: number, sh: number): ImageData {
    let [x, y, width, height] = [sx, sy, sw, sh].map((value) =>
      toLong(value),
    ) as [number, number, number, number];
    if (width === 0 || height === 0)
      throw new DOMException(
        `${prefix("getImageData", this.type)}The source ${width === 0 ? "width" : "height"} is 0.`,
        "IndexSizeError",
      );
    if (width < 0) [x, width] = [x + width, -width];
    if (height < 0) [y, height] = [y + height, -height];
    if (width * height * 4 > 2 ** 31 - 1)
      throw new RangeError(
        `${prefix("getImageData", this.type)}Out of memory at ImageData creation.`,
      );
    this.begin();
    const bytes = commands.query(OP.getImageData, [x, y, width, height]);
    const data = new Uint8ClampedArray(width * height * 4);
    data.set(bytes.subarray(0, data.length));
    return new ImageData(data, width, height);
  }

  putImageData(
    imageData: ImageData,
    dx: number,
    dy: number,
    dirtyX = 0,
    dirtyY = 0,
    dirtyWidth?: number,
    dirtyHeight?: number,
  ): void {
    if (!(imageData instanceof ImageData))
      throw new TypeError(
        `${prefix("putImageData", this.type)}parameter 1 is not of type 'ImageData'.`,
      );
    const values = [
      imageData.width,
      imageData.height,
      toLong(dx),
      toLong(dy),
      toLong(dirtyX),
      toLong(dirtyY),
      toLong(dirtyWidth ?? imageData.width),
      toLong(dirtyHeight ?? imageData.height),
    ];
    this.begin();
    commands.query(
      OP.putImageData,
      values,
      imageData.data.buffer.slice(
        imageData.data.byteOffset,
        imageData.data.byteOffset + imageData.data.byteLength,
      ),
    );
  }

  drawFocusIfNeeded(): void {}

  scrollPathIntoView(): void {}
}

export class CanvasRenderingContext2D extends BaseContext {
  get canvas(): unknown {
    return this.surface.element;
  }
}

export class OffscreenCanvasRenderingContext2D extends BaseContext {
  get canvas(): unknown {
    return this.surface.element;
  }
}

function snapshotOf(source: CanvasSource, values: Array<number>): number {
  if (source.kind === "image")
    return commands.numbers(OP.imageSnapshot, [source.id, ...values])[0] ?? 0;
  commands.target(source.id);
  return commands.numbers(OP.snapshot, values)[0] ?? 0;
}

const offscreen = new WeakMap<OffscreenCanvas, Surface | null>();

function offscreenSurface(canvas: OffscreenCanvas, method: string): Surface {
  const surface = offscreen.get(canvas);
  if (surface == null)
    throw new DOMException(
      `${prefix(method, "OffscreenCanvas")}Cannot ${method === "getContext" ? "get context" : "use"} from a canvas that has transferred its control to offscreen.`,
      "InvalidStateError",
    );
  return surface;
}

export class OffscreenCanvas {
  oncontextlost: ((event: Event) => void) | null = null;
  oncontextrestored: ((event: Event) => void) | null = null;

  constructor(width: number, height: number, id = 0) {
    const surface = new Surface(
      toUnsigned(width),
      toUnsigned(height),
      null,
      id,
    );
    surface.element = this;
    offscreen.set(this, surface);
  }

  get width(): number {
    return offscreen.get(this)?.width ?? 0;
  }

  set width(value: number) {
    const surface = offscreen.get(this);
    surface?.resize(toUnsigned(value), surface.height);
  }

  get height(): number {
    return offscreen.get(this)?.height ?? 0;
  }

  set height(value: number) {
    const surface = offscreen.get(this);
    surface?.resize(surface.width, toUnsigned(value));
  }

  getContext(
    type: string,
    options: Record<string, unknown> = {},
  ): OffscreenCanvasRenderingContext2D | null {
    if (type !== "2d") {
      offscreenSurface(this, "getContext");
      if (["webgl", "webgl2", "bitmaprenderer", "webgpu"].includes(type))
        return null;
      throw new TypeError(
        `${prefix("getContext", "OffscreenCanvas")}The provided value '${type}' is not a valid enum value of type OffscreenRenderingContextType.`,
      );
    }
    const surface = offscreenSurface(this, "getContext");
    surface.context ??= new OffscreenCanvasRenderingContext2D(
      surface,
      options,
      "OffscreenCanvasRenderingContext2D",
    );
    surface.ensure();
    return surface.context as OffscreenCanvasRenderingContext2D;
  }

  transferToImageBitmap(): ImageBitmap {
    const surface = offscreenSurface(this, "transferToImageBitmap");
    const { width, height } = surface;
    const id = snapshotOf(surface.source(), [
      0,
      0,
      width,
      height,
      width,
      height,
      0,
      1,
    ]);
    commands.target(surface.id);
    commands.push(OP.save);
    commands.push(OP.transform, ...IDENTITY);
    commands.push(OP.clearRect, 0, 0, width, height);
    commands.push(OP.restore);
    return new ImageBitmap(id, width, height);
  }

  async convertToBlob(
    options: { type?: string; quality?: number } = {},
  ): Promise<Blob> {
    const surface = offscreenSurface(this, "convertToBlob");
    const blob = surface.blob(options.type ?? "image/png", options.quality);
    if (blob == null)
      throw new DOMException(
        `${prefix("convertToBlob", "OffscreenCanvas")}The size of the OffscreenCanvas is zero.`,
        "IndexSizeError",
      );
    return blob;
  }

  get [Symbol.toStringTag](): string {
    return "OffscreenCanvas";
  }
}

export function surfaceOfOffscreen(canvas: OffscreenCanvas): Surface | null {
  return offscreen.get(canvas) ?? null;
}

addImageSource((value) => {
  if (value instanceof ImageBitmap) {
    const handle = value.handle;
    if (handle == null)
      throw new DOMException(
        "The image source is detached.",
        "InvalidStateError",
      );
    return handle;
  }
  if (!(value instanceof OffscreenCanvas)) return;
  const surface = offscreen.get(value);
  if (surface == null)
    throw new DOMException(
      "The image source is detached.",
      "InvalidStateError",
    );
  return surface.source();
});

registerHostType({
  name: "ImageBitmap",
  matches: (value) => value instanceof ImageBitmap,
  clone: (value) => {
    const handle = (value as ImageBitmap).handle;
    if (handle == null) return [0, 0, 0];
    const id = snapshotOf(handle, [
      0,
      0,
      handle.width,
      handle.height,
      handle.width,
      handle.height,
      0,
      1,
    ]);
    return [id, handle.width, handle.height];
  },
  transfer: (value) => (value as ImageBitmap).detach(),
  isDetached: (value) => (value as ImageBitmap).handle == null,
  create: ([id = 0, width = 0, height = 0]) =>
    new ImageBitmap(id, width, height),
});

registerHostType({
  name: "OffscreenCanvas",
  matches: (value) => value instanceof OffscreenCanvas,
  transfer: (value) => {
    const canvas = value as OffscreenCanvas;
    const surface = offscreenSurface(canvas, "postMessage");
    if (surface.context != null)
      throw new DOMException(
        "Cannot transfer an OffscreenCanvas with a rendering context.",
        "InvalidStateError",
      );
    const id = surface.ensure();
    releases?.unregister(surface);
    offscreen.set(canvas, null);
    return [id, surface.width, surface.height];
  },
  isDetached: (value) => offscreen.get(value as OffscreenCanvas) == null,
  create: ([id = 0, width = 0, height = 0]) =>
    new OffscreenCanvas(width, height, id),
});

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return blobBytes(blob);
}

export function decodeImage(
  bytes: Uint8Array,
): { id: number; width: number; height: number } | null {
  const copy = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const [id = 0, width = 0, height = 0] = commands.numbers(OP.decode, [], copy);
  return id === 0 ? null : { id, width, height };
}

type BitmapOptions = {
  imageOrientation?: string;
  resizeWidth?: number;
  resizeHeight?: number;
  resizeQuality?: string;
};

async function bitmapSource(image: unknown): Promise<CanvasSource | null> {
  const method = "createImageBitmap";
  if (image instanceof Blob) {
    const decoded = decodeImage(await bytesOf(image));
    if (decoded == null)
      throw new DOMException(
        `${prefix(method, "Window")}The source image could not be decoded.`,
        "InvalidStateError",
      );
    const source: CanvasSource = { kind: "image", ...decoded };
    track(source, OP.release, decoded.id);
    return source;
  }
  if (image instanceof ImageData) {
    const copy = image.data.buffer.slice(
      image.data.byteOffset,
      image.data.byteOffset + image.data.byteLength,
    );
    const id =
      commands.numbers(
        OP.imageFromData,
        [image.width, image.height],
        copy,
      )[0] ?? 0;
    const source: CanvasSource = {
      kind: "image",
      id,
      width: image.width,
      height: image.height,
    };
    track(source, OP.release, id);
    return source;
  }
  return resolveSource(image, method, "Window");
}

function scaledSize(
  width: number,
  height: number,
  options: BitmapOptions | undefined,
): [number, number] {
  const ratio = width / height;
  const { resizeWidth, resizeHeight } = options ?? {};
  return [
    resizeWidth ??
      (resizeHeight == null ? width : Math.round(resizeHeight * ratio)),
    resizeHeight ??
      (resizeWidth == null ? height : Math.round(resizeWidth / ratio)),
  ];
}

export async function createImageBitmap(
  image: unknown,
  ...rest: Array<unknown>
): Promise<ImageBitmap> {
  const hasCrop = rest.length >= 4;
  const crop = hasCrop ? rest.slice(0, 4).map((value) => toLong(value)) : [];
  if (crop[2] === 0 || crop[3] === 0)
    throw new DOMException(
      `${prefix("createImageBitmap", "Window")}The crop rect ${crop[2] === 0 ? "width" : "height"} is 0.`,
      "IndexSizeError",
    );
  const options = rest[hasCrop ? 4 : 0] as BitmapOptions | undefined;
  const source = await bitmapSource(image);
  if (source == null)
    throw new DOMException(
      `${prefix("createImageBitmap", "Window")}The image element contains no image data.`,
      "InvalidStateError",
    );
  let [sx = 0, sy = 0, sw = source.width, sh = source.height] = crop;
  if (sw < 0) [sx, sw] = [sx + sw, -sw];
  if (sh < 0) [sy, sh] = [sy + sh, -sh];
  const [width, height] = scaledSize(sw, sh, options);
  const quality = ["pixelated", "low", "medium", "high"].indexOf(
    options?.resizeQuality ?? "low",
  );
  const id = snapshotOf(source, [
    sx,
    sy,
    sw,
    sh,
    width,
    height,
    options?.imageOrientation === "flipY" ? 1 : 0,
    Math.max(0, quality),
  ]);
  return new ImageBitmap(id, width, height);
}

export const canvasGlobals = {
  CanvasRenderingContext2D,
  OffscreenCanvasRenderingContext2D,
  CanvasGradient,
  CanvasPattern,
  ImageData,
  ImageBitmap,
  OffscreenCanvas,
  Path2D,
  TextMetrics,
  DOMMatrix,
  DOMMatrixReadOnly,
  DOMPoint,
  DOMPointReadOnly,
  DOMRect,
  DOMRectList,
  DOMRectReadOnly,
  createImageBitmap,
};
