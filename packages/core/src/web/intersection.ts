import type { DOMRectLike, SNDocument } from "#renderer";
import { html, nativeHost, onLayout, SNElement } from "#renderer";

type Box = { x: number; y: number; width: number; height: number };

export type IntersectionObserverEntry = {
  target: SNElement;
  time: number;
  isIntersecting: boolean;
  intersectionRatio: number;
  boundingClientRect: DOMRectLike;
  intersectionRect: DOMRectLike;
  rootBounds: DOMRectLike | null;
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

function rectLike({ x, y, width, height }: Box): DOMRectLike {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
  };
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
  const overflow = `${computed?.(element.nodeId, "overflow-x") ?? ""} ${computed?.(element.nodeId, "overflow-y") ?? ""}`;
  const doesClip = /hidden|scroll|auto|clip/.test(overflow);
  state.scrollers.set(element, doesClip);
  return doesClip;
}

function viewport(): Box {
  const [width = 0, height = 0] = nativeHost()?.viewport?.() ?? [];
  return { x: 0, y: 0, width, height };
}

function marginValue(part: string | undefined, size: number): number {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)?$/.exec(part ?? "");
  if (match == null) return 0;
  const number = Number(match[1]);
  return match[2] === "%" ? (number / 100) * size : number;
}

function margins(
  rootMargin: string,
  root: Box,
): [number, number, number, number] {
  const parts = rootMargin.trim().split(/\s+/);
  const [top, right = top, bottom = top, left = right] = parts;
  return [
    marginValue(top, root.height),
    marginValue(right, root.width),
    marginValue(bottom, root.height),
    marginValue(left, root.width),
  ];
}

export class IntersectionObserver {
  private readonly callback: Callback;
  private readonly targets = new Map<
    SNElement,
    { index: number; isIntersecting: boolean }
  >();
  private records: Array<IntersectionObserverEntry> = [];
  readonly root: SNElement | SNDocument | null;
  readonly rootMargin: string;
  readonly thresholds: ReadonlyArray<number>;

  constructor(callback: Callback, options: Options = {}) {
    this.callback = callback;
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? "0px";
    const threshold = options.threshold ?? 0;
    this.thresholds = (
      Array.isArray(threshold) ? threshold : [threshold]
    ).toSorted((a, b) => a - b);
    if (
      this.thresholds.some(
        (value) => value < 0 || value > 1 || Number.isNaN(value),
      )
    )
      throw new RangeError("Threshold values must be numbers between 0 and 1.");
  }

  private measure(
    target: SNElement,
    bounds: Box,
    time: number,
  ): IntersectionObserverEntry {
    const box = target.getBoundingClientRect();
    let visible: Box | null = target.isConnected ? box : null;
    for (
      let ancestor = target.parent;
      visible != null &&
      ancestor instanceof SNElement &&
      ancestor !== this.root;
      ancestor = ancestor.parent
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
      boundingClientRect: box,
      intersectionRect: rectLike(
        visible ?? { x: 0, y: 0, width: 0, height: 0 },
      ),
      rootBounds: rectLike(bounds),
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
    const [top, right, bottom, left] = margins(this.rootMargin, rootBox);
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
