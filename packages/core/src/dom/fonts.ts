import { flush, nativeHost, SNDocument } from "#renderer";
import {
  DOMException,
  Event,
  EventTarget,
  withEventHandlers,
} from "#web/events";

type FontFaceStatus = "unloaded" | "loading" | "loaded" | "error";

type Described = {
  key: string;
  family: string;
  weight: string;
  style: string;
  stretch: string;
  unicodeRange: string;
  display: string;
  status: FontFaceStatus;
};

type Wanted = {
  families: Array<string>;
  italic: boolean;
  weight: number;
  stretch: number;
};

const CREATE = Symbol("create");
const SIZE =
  /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px|pt|pc|em|rem|ex|ch|cm|mm|q|in|vw|vh|vmin|vmax|%)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|larger|smaller)(?:\/\S+)?$/i;
const STRETCHES: Record<string, number> = {
  "ultra-condensed": 50,
  "extra-condensed": 62.5,
  condensed: 75,
  "semi-condensed": 87.5,
  normal: 100,
  "semi-expanded": 112.5,
  expanded: 125,
  "extra-expanded": 150,
  "ultra-expanded": 200,
};
const WEIGHTS: Record<string, number> = {
  normal: 400,
  bold: 700,
  bolder: 700,
  lighter: 100,
};

function ignore(): void {}

class Deferred<T> {
  private resolver: (value: T) => void = ignore;
  private rejecter: (reason: unknown) => void = ignore;
  readonly promise: Promise<T>;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolver = resolve;
      this.rejecter = reject;
    });
    void Promise.allSettled([this.promise]);
  }

  resolve(value: T): void {
    this.resolver(value);
  }

  reject(reason: unknown): void {
    this.rejecter(reason);
  }
}

export class FontFace {
  private readonly deferred = new Deferred<FontFace>();
  private readonly owner: FontFaceSet;
  family = "";
  weight = "normal";
  style = "normal";
  stretch = "normal";
  unicodeRange = "U+0-10FFFF";
  display = "auto";
  readonly featureSettings = "normal";
  readonly variationSettings = "normal";
  readonly variant = "normal";
  readonly ascentOverride = "normal";
  readonly descentOverride = "normal";
  readonly lineGapOverride = "normal";
  readonly sizeAdjust = "100%";
  status: FontFaceStatus = "unloaded";
  index = 0;

  constructor(token: unknown, owner: unknown) {
    if (token !== CREATE || !(owner instanceof EventTarget))
      throw new TypeError(
        "Failed to construct 'FontFace': Svelte Native loads fonts only from @font-face rules",
      );
    this.owner = owner as FontFaceSet;
  }

  get loaded(): Promise<FontFace> {
    return this.deferred.promise;
  }

  async load(): Promise<FontFace> {
    if (this.status === "unloaded") {
      this.owner.update(this, "loading");
      nativeHost()?.loadFont?.(this.index);
    }
    return this.loaded;
  }

  describe(described: Described, index: number): void {
    this.index = index;
    this.family = described.family;
    this.weight = described.weight;
    this.style = described.style;
    this.stretch = described.stretch;
    this.unicodeRange = described.unicodeRange;
    this.display = described.display;
  }

  settle(status: FontFaceStatus): boolean {
    if (status === this.status) return false;
    if (status === "unloaded" && this.status === "loading") return false;
    this.status = status;
    if (status === "loaded") this.deferred.resolve(this);
    else if (status === "error")
      this.deferred.reject(
        new DOMException("A network error occurred.", "NetworkError"),
      );
    return true;
  }

  covers(points: Array<number>): boolean {
    const ranges = this.unicodeRange.split(",").map((range) => {
      const [start = "0", end = start] = range.trim().slice(2).split("-", 2);
      return [Number.parseInt(start, 16), Number.parseInt(end, 16)] as const;
    });
    return points.some((point) =>
      ranges.some(([start, end]) => point >= start && point <= end),
    );
  }

  rank(wanted: Wanted): [number, number, number] {
    const style = this.style.split(" ", 1)[0] ?? "normal";
    const order = wanted.italic
      ? ["italic", "oblique", "normal"]
      : ["normal", "oblique", "italic"];
    const [low = 400, high = low] = this.weight
      .split(" ")
      .map((word) => WEIGHTS[word] ?? Number(word));
    const [narrow = 100, wide = narrow] = this.stretch
      .split(" ")
      .map((word) => STRETCHES[word] ?? Number(word.replace("%", "")));
    return [
      distance(wanted.stretch, narrow, wide, wanted.stretch > 100),
      order.indexOf(style),
      weightDistance(wanted.weight, low, high),
    ];
  }
}

function distance(
  desired: number,
  low: number,
  high: number,
  isWider: boolean,
): number {
  if (desired >= low && desired <= high) return 0;
  const below = desired - high;
  const above = low - desired;
  if (isWider) return above > 0 ? above : 1000 + below;
  return below > 0 ? below : 1000 + above;
}

function weightDistance(desired: number, low: number, high: number): number {
  if (desired < 400 || desired > 500)
    return distance(desired, low, high, desired > 500);
  if (desired >= low && desired <= high) return 0;
  const below = desired - high;
  const above = low - desired;
  if (above > 0 && low <= 500) return above;
  return below > 0 ? 500 + below : 1000 + above;
}

export class FontFaceSetLoadEvent extends Event {
  readonly fontfaces: ReadonlyArray<FontFace>;

  constructor(type: string, init: { fontfaces?: Array<FontFace> } = {}) {
    super(type);
    this.fontfaces = Object.freeze([...(init.fontfaces ?? [])]);
  }
}

function parseFont(font: string): Wanted {
  const words = font.trim().match(/"[^"]*"|'[^']*'|[^\s,]+|,/g) ?? [];
  let isItalic = false;
  let weight = 400;
  let stretch = 100;
  let at = 0;
  for (; at < words.length; at += 1) {
    const word = words[at] ?? "";
    if (SIZE.test(word)) break;
    const lower = word.toLowerCase();
    if (lower === "italic" || lower === "oblique") isItalic = true;
    else if (WEIGHTS[lower] != null) weight = WEIGHTS[lower];
    else if (lower !== "normal" && STRETCHES[lower] != null)
      stretch = STRETCHES[lower];
    else if (/^\d+$/.test(lower)) weight = Number(lower);
  }
  if (at >= words.length - 1)
    throw new DOMException(
      `Could not resolve '${font}' as a font.`,
      "SyntaxError",
    );
  const families: Array<string> = [];
  let current: Array<string> = [];
  for (const word of [...words.slice(at + 1), ","]) {
    if (word !== ",") {
      current.push(word.replace(/^(["'])(.*)\1$/, "$2"));
      continue;
    }
    if (current.length > 0) families.push(current.join(" ").toLowerCase());
    current = [];
  }
  return { families, italic: isItalic, weight, stretch };
}

function compare(
  a: [number, number, number],
  b: [number, number, number],
): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function codePoints(text: string): Array<number> {
  const points: Array<number> = Array.from(
    text,
    (character) => character.codePointAt(0) ?? 0,
  );
  return points;
}

export class FontFaceSet extends EventTarget {
  private faces: Array<FontFace> = [];
  private readonly byKey = new Map<string, FontFace>();
  private report = "";
  private readyDeferred = new Deferred<FontFaceSet>();
  private isLoading = false;
  private done: Array<FontFace> = [];
  private failed: Array<FontFace> = [];
  onloading: ((event: FontFaceSetLoadEvent) => void) | null = null;
  onloadingdone: ((event: FontFaceSetLoadEvent) => void) | null = null;
  onloadingerror: ((event: FontFaceSetLoadEvent) => void) | null = null;

  constructor() {
    super();
    this.readyDeferred.resolve(this);
  }
  private record(face: FontFace, status: FontFaceStatus): void {
    if (!face.settle(status)) return;
    if (status === "loaded") this.done.push(face);
    else if (status === "error") this.failed.push(face);
  }

  private list(): Array<FontFace> {
    this.sync();
    return this.faces;
  }

  private matching(font: string, text: string): Array<FontFace> {
    const wanted = parseFont(font);
    const points = codePoints(text);
    const found: Array<FontFace> = [];
    for (const family of wanted.families) {
      const ranked = this.list()
        .filter((face) => face.family.toLowerCase() === family)
        .map((face) => ({ face, rank: face.rank(wanted) }));
      let best = ranked[0]?.rank;
      for (const { rank } of ranked)
        if (best != null && compare(rank, best) < 0) best = rank;
      for (const { face, rank } of ranked)
        if (best != null && compare(rank, best) === 0 && face.covers(points))
          found.push(face);
    }
    return found;
  }

  private recount(): void {
    const isLoading = this.faces.some((face) => face.status === "loading");
    if (isLoading && !this.isLoading) {
      this.isLoading = true;
      this.readyDeferred = new Deferred<FontFaceSet>();
      queueMicrotask(() => {
        this.dispatchEvent(new FontFaceSetLoadEvent("loading"));
      });
    }
    if (isLoading || !this.isLoading) return;
    setTimeout(() => {
      if (
        !this.isLoading ||
        this.faces.some((face) => face.status === "loading")
      )
        return;
      this.isLoading = false;
      const done = this.done;
      const failed = this.failed;
      this.done = [];
      this.failed = [];
      this.dispatchEvent(
        new FontFaceSetLoadEvent("loadingdone", { fontfaces: done }),
      );
      if (failed.length > 0)
        this.dispatchEvent(
          new FontFaceSetLoadEvent("loadingerror", { fontfaces: failed }),
        );
      this.readyDeferred.resolve(this);
    }, 0);
  }

  get ready(): Promise<FontFaceSet> {
    this.sync();
    return this.readyDeferred.promise;
  }

  get status(): "loading" | "loaded" {
    this.sync();
    return this.isLoading ? "loading" : "loaded";
  }

  get size(): number {
    return this.list().length;
  }

  has(face: FontFace): boolean {
    return this.list().includes(face);
  }

  add(face: FontFace): this {
    if (!this.has(face))
      throw new DOMException(
        "Only faces from @font-face rules are supported.",
        "NotSupportedError",
      );
    return this;
  }

  delete(_face: FontFace): boolean {
    return false;
  }

  clear(): void {}

  forEach(
    callback: (face: FontFace, key: FontFace, set: FontFaceSet) => void,
    thisArgument?: unknown,
  ): void {
    for (const face of this.list())
      callback.call(thisArgument, face, face, this);
  }

  values(): IterableIterator<FontFace> {
    return this.list().values();
  }

  keys(): IterableIterator<FontFace> {
    return this.list().values();
  }

  *entries(): IterableIterator<[FontFace, FontFace]> {
    for (const face of this.list()) yield [face, face];
  }

  [Symbol.iterator](): IterableIterator<FontFace> {
    return this.values();
  }

  check(font: string, text = " "): boolean {
    return this.matching(font, text).every((face) => face.status === "loaded");
  }

  async load(font: string, text = " "): Promise<Array<FontFace>> {
    return Promise.all(
      this.matching(font, text).map(async (face) => face.load()),
    );
  }

  update(face: FontFace, status: FontFaceStatus): void {
    this.record(face, status);
    this.recount();
  }

  sync(): void {
    flush();
    const report = nativeHost()?.fonts?.() ?? "[]";
    if (report === this.report) return;
    this.report = report;
    const described = JSON.parse(report) as Array<Described>;
    const faces: Array<FontFace> = [];
    for (const [index, entry] of described.entries()) {
      let face = this.byKey.get(entry.key);
      if (face == null) {
        face = new FontFace(CREATE, this);
        this.byKey.set(entry.key, face);
      }
      face.describe(entry, index);
      faces.push(face);
      this.record(face, entry.status);
    }
    this.faces = faces;
    this.recount();
  }
}

const fonts = new FontFaceSet();

export function installFonts(): Record<string, unknown> {
  Object.defineProperty(SNDocument.prototype, "fonts", {
    configurable: true,
    enumerable: true,
    get: () => fonts,
  });
  const host = nativeHost();
  if (host != null)
    host.fontsChanged = () => {
      fonts.sync();
    };
  return { FontFace, FontFaceSet, FontFaceSetLoadEvent };
}

withEventHandlers(FontFaceSet);
