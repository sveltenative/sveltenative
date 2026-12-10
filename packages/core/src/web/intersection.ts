import type { SNDocument } from "#renderer";
import { html, nativeHost, onLayout, slots, SNElement } from "#renderer";
import { DOMException } from "./events.ts";
import { DOMRectReadOnly } from "./geometry.ts";

type Box = { x: number; y: number; width: number; height: number };

export type IntersectionObserverEntry = {
  target: SNElement;
  time: number;
  isIntersecting: boolean;
  intersectionRatio: number;
  boundingClientRect: DOMRectReadOnly;
  intersectionRect: DOMRectReadOnly;
  rootBounds: DOMRectReadOnly | null;
};

type Options = {
  root?: SNElement | SNDocument | null;
  rootMargin?: string;
  threshold?: number | Array<number>;
};

type Callback = (
  entries: Array<IntersectionObserverEntry>,
  observer: IntersectionObserver,
) => void;

const observers = new Set<IntersectionObserver>();
const state = { isScheduled: false, scrollers: new Map<SNElement, boolean>() };

function readOnly({ x, y, width, height }: Box): DOMRectReadOnly {
  return new DOMRectReadOnly(x, y, width, height);
}

function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right < x || bottom < y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

function isClipping(element: SNElement): boolean {
  const cached = state.scrollers.get(element);
  if (cached != null) return cached;
  const computed = nativeHost()?.computed;
  const overflow = `${computed?.(slots(element).nodeId, "overflow-x") ?? ""} ${computed?.(slots(element).nodeId, "overflow-y") ?? ""}`;
  const doesClip = /hidden|scroll|auto|clip/.test(overflow);
  state.scrollers.set(element, doesClip);
  return doesClip;
}

function viewport(): Box {
  const [width = 0, height = 0] = nativeHost()?.viewport?.() ?? [];
  return { x: 0, y: 0, width, height };
}

const CONSTRUCT = "Failed to construct 'IntersectionObserver': ";
const MARGIN = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|%)$/i;

type Margin = { value: number; isPercent: boolean };

function parseMargins(text: string): [Margin, Margin, Margin, Margin] {
  const parts = text.split(/[\t\n\f\r ]+/).filter((part) => part !== "");
  const parsed: Array<Margin> = [];
  for (const part of parts) {
    if (parsed.length === 4)
      throw new DOMException(
        `${CONSTRUCT}Extra text found at the end of rootMargin.`,
        "SyntaxError",
      );
    const match = MARGIN.exec(part);
    if (match == null)
      throw new DOMException(
        `${CONSTRUCT}rootMargin must be specified in absolute length units or percent.`,
        "SyntaxError",
      );
    const isPercent = match[2] === "%";
    const value = Number(match[1]);
    parsed.push({ value: isPercent ? value : Math.trunc(value), isPercent });
  }
  const zero = { value: 0, isPercent: false };
  const [top = zero, right = top, bottom = top, left = right] = parsed;
  return [top, right, bottom, left];
}

function marginValue({ value, isPercent }: Margin, size: number): number {
  return isPercent ? (value / 100) * size : value;
}

function thresholdsOf(threshold: number | Array<number>): Array<number> {
  const values = (Array.isArray(threshold) ? threshold : [threshold]).map(
    Number,
  );
  if (values.some((value) => !Number.isFinite(value)))
    throw new TypeError(
      `${CONSTRUCT}Failed to read the 'threshold' property from 'IntersectionObserverInit': The provided double value is non-finite.`,
    );
  if (values.some((value) => value < 0 || value > 1))
    throw new RangeError(
      `${CONSTRUCT}Threshold values must be numbers between 0 and 1`,
    );
  return values.length === 0
    ? [0]
    : values.map((value) => Math.fround(value)).toSorted((a, b) => a - b);
}

export class IntersectionObserver {
  private readonly callback: Callback;
  private readonly targets = new Map<
    SNElement,
    { index: number; isIntersecting: boolean }
  >();
  private records: Array<IntersectionObserverEntry> = [];
  private readonly margins: [Margin, Margin, Margin, Margin];
  readonly root: SNElement | SNDocument | null;
  readonly rootMargin: string;
  readonly thresholds: ReadonlyArray<number>;

  constructor(callback: Callback, options: Options = {}) {
    this.callback = callback;
    this.root = options.root ?? null;
    this.margins = parseMargins(options.rootMargin ?? "");
    this.rootMargin = this.margins
      .map(({ value, isPercent }) => `${value}${isPercent ? "%" : "px"}`)
      .join(" ");
    this.thresholds = thresholdsOf(options.threshold ?? 0);
  }

  private measure(
    target: SNElement,
    bounds: Box,
    time: number,
  ): IntersectionObserverEntry {
    const box = target.getBoundingClientRect();
    let visible: Box | null = target.isConnected ? box : null;
    for (
      let ancestor = slots(target).parent;
      visible != null &&
      ancestor instanceof SNElement &&
      ancestor !== this.root;
      ancestor = slots(ancestor).parent
    ) {
      if (ancestor !== html && isClipping(ancestor))
        visible = intersect(visible, ancestor.getBoundingClientRect());
    }
    visible = visible == null ? null : intersect(visible, bounds);
    const area = box.width * box.height;
    const ratio =
      visible == null
        ? 0
        : area > 0
          ? (visible.width * visible.height) / area
          : 1;
    return {
      target,
      time,
      isIntersecting: visible != null,
      intersectionRatio: ratio,
      boundingClientRect: readOnly(box),
      intersectionRect: readOnly(
        visible ?? { x: 0, y: 0, width: 0, height: 0 },
      ),
      rootBounds: readOnly(bounds),
    };
  }
  observe(target: SNElement): void {
    if (this.targets.has(target)) return;
    this.targets.set(target, { index: -1, isIntersecting: false });
    observers.add(this);
    schedule();
  }

  unobserve(target: SNElement): void {
    this.targets.delete(target);
    if (this.targets.size === 0) observers.delete(this);
  }

  disconnect(): void {
    this.targets.clear();
    observers.delete(this);
  }

  takeRecords(): Array<IntersectionObserverEntry> {
    const { records } = this;
    this.records = [];
    return records;
  }

  check(): void {
    const rootBox =
      this.root instanceof SNElement
        ? this.root.getBoundingClientRect()
        : viewport();
    const [top, right, bottom, left] = [
      marginValue(this.margins[0], rootBox.height),
      marginValue(this.margins[1], rootBox.width),
      marginValue(this.margins[2], rootBox.height),
      marginValue(this.margins[3], rootBox.width),
    ];
    const bounds: Box = {
      x: rootBox.x - left,
      y: rootBox.y - top,
      width: rootBox.width + left + right,
      height: rootBox.height + top + bottom,
    };
    const time = performance.now();
    for (const [target, previous] of this.targets) {
      const entry = this.measure(target, bounds, time);
      const index = entry.isIntersecting
        ? this.thresholds.filter((value) => entry.intersectionRatio >= value)
            .length
        : 0;
      if (
        index === previous.index &&
        entry.isIntersecting === previous.isIntersecting
      )
        continue;
      this.targets.set(target, { index, isIntersecting: entry.isIntersecting });
      this.records.push(entry);
    }
    if (this.records.length > 0) this.callback(this.takeRecords(), this);
  }
}

function checkAll(): void {
  state.isScheduled = false;
  state.scrollers.clear();
  for (const observer of observers) observer.check();
}

function schedule(): void {
  if (state.isScheduled) return;
  state.isScheduled = true;
  setTimeout(checkAll, 0);
}

onLayout(() => {
  if (observers.size > 0) schedule();
});
