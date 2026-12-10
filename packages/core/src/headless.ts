import type { Component } from "svelte";
import { Buffer } from "node:buffer";
import { flushSync, mount, unmount } from "svelte";
import { binding } from "#binding";
import type { AXAction, AXNode, AXUpdate, Rect } from "./a11y.ts";
import type { HeadlessNative, ModuleStub } from "./headless-natives.ts";
import type { CoreStats, Host, HostStorage } from "./host.ts";
import type { Point } from "./renderer.ts";
import { decode, tree } from "./a11y.ts";
import { installAnimations, pumpEvents } from "./dom/animation.ts";
import { installFonts } from "./dom/fonts.ts";
import { keyboardChanged, viewportResized } from "./dom/window.ts";
import { canvasRun } from "./headless-canvas.ts";
import { HeadlessData } from "./headless-data.ts";
import { loadFontFace } from "./headless-fonts.ts";
import { HeadlessNatives } from "./headless-natives.ts";
import { HeadlessWeb, transfer } from "./headless-web.ts";
import { HeadlessWorkers } from "./headless-workers.ts";
import { imageSize } from "./image-size.ts";
import renderer, {
  activate,
  activeElement,
  body,
  clear,
  connect,
  didPerformAction,
  didTabFocus,
  elementById,
  emulateTyping,
  flush,
  hostFailed,
  hostFocused,
  hostLoaded,
  hostScrolled,
  html,
  nativeHost,
  shouldInsertKey,
  SNElement,
} from "./renderer.ts";
import { CacheStorage } from "./web/caches.ts";
import { connectCanvas } from "./web/canvas-commands.ts";
import { settleAfterHostEvents } from "./web/channel.ts";
import { hostDataStore } from "./web/data-store.ts";
import { report } from "./web/events.ts";
import { createIndexedDB } from "./web/indexeddb.ts";
import { IntersectionObserver } from "./web/intersection.ts";
import { connectMessaging, messagingGlobals } from "./web/messaging.ts";
import { serveEngine } from "./web/storage-server.ts";
import { SNStorage, withPropertyAccess } from "./web/storage.ts";

export type Viewport = {
  width: number;
  height: number;
  fontScale?: number;
  dark?: boolean;
  safeArea?: Array<number>;
  reducedMotion?: boolean;
  scale?: number;
};
const PHONE: Viewport = { width: 390, height: 844 };
const FRAME = 1000 / 60;
const SETTLE_ROUNDS = 50;

type ImageSize = [number, number] | null;

export type Options = {
  viewport?: Viewport;
  storage?: Map<string, string>;
  data?: HeadlessData;
  images?: (src: string) => ImageSize;
  modules?: Record<string, ModuleStub>;
  views?: Record<string, ModuleStub>;
};

export type SvgCommand = {
  kind:
    | "fill"
    | "stroke"
    | "push"
    | "pop"
    | "image"
    | "shape"
    | "picture"
    | "text";
  node: number | null;
  transform: Array<number>;
  bounds: Array<number> | null;
  verbs: Array<number>;
  points: Array<number>;
  paint: string | null;
  width: number | null;
  dashes: Array<number>;
  opacity: number | null;
  clips: number;
};
export type SvgDrawing = { key: string; commands: Array<SvgCommand> };

type NativeCore = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
  setViewport: (viewport: Viewport) => void;
  computed: (id: number, property: string) => string | null;
  rect: (id: number) => Array<number> | null;
  scrollSize: (id: number) => Array<number> | null;
  pseudo: (id: number, tag: string) => number | null;
  fragments: (id: number) => Array<number>;
  hitTest: (x: number, y: number) => number | null;
  hitTestSurface: (surface: number, x: number, y: number) => number | null;
  paintLayers: () => Array<number>;
  setSurface: (
    id: number,
    width?: number | null,
    insets?: Array<number> | null,
  ) => void;
  setScroll: (id: number, x: number, y: number) => void;
  scroll: (id: number) => Array<number> | null;
  query: (scope: number, selector: string) => Array<number> | null;
  mediaMatches: (query: string) => boolean;
  svg: (id: number) => SvgDrawing | null;
  a11yTree: () => Uint8Array;
  a11yChanges: () => Uint8Array;
  a11yFocusOrder: () => Array<number>;
  animations: (request: string) => string;
  fonts: () => string;
  fontFaces: () => Array<{ sources: Array<{ url: string; local: boolean }> }>;
  setFontStatus: (index: number, status: number) => void;
  frame: () => number;
  stats: () => CoreStats;
};

const native = binding as {
  Core: new () => NativeCore;
  a11yRoles: () => Array<string>;
};
const roles = native.a11yRoles();

function* elements(root: SNElement): Generator<SNElement> {
  for (const child of root.nodes()) {
    if (!(child instanceof SNElement)) {
      continue;
    }

    yield child;
    yield* elements(child);
  }
}

function textOf(element: SNElement): string {
  let out = "";
  for (const child of element.nodes()) {
    if (child instanceof SNElement) out += textOf(child);
    else if (child.kind === "text") out += child.data;
  }
  return out;
}

const shared = new native.Core();
connectCanvas(canvasRun);

function dataImage(src: string): ImageSize {
  const match = /^data:[^,]*;base64,(.*)$/s.exec(src);
  return match == null
    ? null
    : imageSize(Buffer.from(match[1] ?? "", "base64"));
}

export function memoryStorage(map: Map<string, string>): HostStorage {
  return {
    load: () => JSON.stringify(Object.fromEntries(map)),
    set: (key, value) => {
      if (value == null) map.delete(key);
      else map.set(key, value);
    },
    clear: () => {
      map.clear();
    },
  };
}

export class Headless {
  private readonly instance: Record<string, unknown>;
  private readonly images: (src: string) => ImageSize;
  private readonly loaded = new Map<SNElement, string>();
  private readonly requests = new Map<number, AbortController>();
  private viewport: Viewport;
  private time: number;
  readonly core = shared;
  readonly shares: Array<{
    id: number;
    title: string;
    text: string;
    url: string;
  }> = [];
  clipboard = "";
  readonly natives: HeadlessNatives;
  readonly web: HeadlessWeb;
  readonly workers: HeadlessWorkers;

  constructor(
    component: Component,
    { viewport, storage, data, images, modules, views }: Options = {},
  ) {
    this.web = new HeadlessWeb(undefined, data ?? new HeadlessData());
    this.viewport = viewport ?? PHONE;
    this.images = images ?? dataImage;
    this.core.setViewport(this.viewport);
    this.natives = new HeadlessNatives(
      this.core,
      () => this.viewport,
      modules,
      views,
    );
    Object.assign(globalThis, { IntersectionObserver });
    for (const [name, backend] of [
      ["localStorage", memoryStorage(storage ?? new Map<string, string>())],
      ["sessionStorage", null],
    ] as const)
      Object.defineProperty(globalThis, name, {
        value: withPropertyAccess(new SNStorage(backend)),
        writable: true,
        configurable: true,
      });
    const host: Host = {
      apply: (words, strings) => this.core.apply(words, strings),
      rect: (id) => this.core.rect(id),
      scrollSize: (id) => this.core.scrollSize(id),
      hitTest: (x, y) => this.core.hitTest(x, y),
      computed: (id, property) => this.core.computed(id, property),
      query: (scope, selector) => this.core.query(scope, selector),
      mediaMatches: (query) => this.core.mediaMatches(query),
      animations: (request) => this.core.animations(request),
      fonts: () => this.core.fonts(),
      loadFont: (index) => {
        void this.loadFont(index);
      },
      viewport: () => [this.viewport.width, this.viewport.height],
      focusOrder: () => this.core.a11yFocusOrder(),
      scrollTo: (id, x, y) => {
        this.scrollTo(id, x, y);
      },
      native: (handle, name, method, props) =>
        this.natives.call(handle, name, method, props),
      web: (op, id, json, data) => this.web.call(op, id, json, data),
      request: (id, method, url, headers, body) => {
        const controller = new AbortController();
        this.requests.set(id, controller);
        void transfer(
          host,
          id,
          url,
          { method, headers, body },
          controller.signal,
        ).finally(() => this.requests.delete(id));
      },
      cancelRequest: (id) => {
        this.requests.get(id)?.abort();
        this.web.cancel(id);
      },
      share: (id, title, text, url) => {
        this.shares.push({ id, title, text, url });
      },
      canvas: canvasRun,
      readClipboard: () => this.clipboard,
      writeClipboard: (text) => {
        this.clipboard = text;
      },
    };
    this.workers = new HeadlessWorkers({
      target: () => host,
      report,
      source: async () => {
        const { workerRuntime } = await import("./vite-workers.ts");
        return workerRuntime();
      },
    });
    Object.assign(host, this.workers.host());
    connectMessaging(host);
    Object.assign(globalThis, messagingGlobals);
    connect(host);
    settleAfterHostEvents(() => {
      this.settle();
    });
    this.natives.connect(host);
    this.web.connect(host);
    const store = hostDataStore("http://localhost");
    if (store != null) {
      const indexedDB = createIndexedDB(store);
      const caches = new CacheStorage(store);
      serveEngine({ indexedDB, caches });
      const storage = Object.entries({ ...indexedDB, caches });
      for (const [name, value] of storage)
        Object.defineProperty(globalThis, name, {
          value,
          writable: true,
          configurable: true,
        });
    }
    this.web.setScale(this.viewport.scale ?? 3);
    installAnimations();
    installFonts();
    this.time = (
      JSON.parse(this.core.animations('{"op":"time"}')) as { now: number }
    ).now;
    this.core.animations(JSON.stringify({ op: "clock", time: this.time }));
    clear();
    this.scrollTo(html.nodeId, 0, 0);
    this.instance = mount(component, { target: body, renderer });
    this.settle();
  }

  private async loadFont(index: number): Promise<void> {
    await loadFontFace(
      this.core,
      index,
      nativeHost()?.url ?? "http://localhost/",
    );
    nativeHost()?.fontsChanged?.();
  }

  private scrollTo(id: number, x: number, y: number): void {
    const [, contentWidth = 0, contentHeight = 0, width = 0, height = 0] =
      this.core.scroll(id) ?? [];
    const left = Math.max(0, Math.min(x, contentWidth - width));
    const top = Math.max(0, Math.min(y, contentHeight - height));
    this.core.setScroll(id, left, top);
    hostScrolled(id, left, top);
  }

  private loadImages(): boolean {
    let hasLoaded = false;
    for (const element of elements(body)) {
      const src = element.tag === "img" ? element.attributes.get("src") : null;
      if (src == null || this.loaded.get(element) === src) continue;
      this.loaded.set(element, src);
      const size = this.images(src);
      if (size == null) hostFailed(element.nodeId);
      else hostLoaded(element.nodeId, size[0], size[1]);
      hasLoaded = true;
    }
    return hasLoaded;
  }

  private fragments(id: number): Array<Rect> {
    const values = this.core.fragments(id);
    const out: Array<Rect> = [];
    for (let index = 0; index + 3 < values.length; index += 4) {
      const [x = 0, y = 0, width = 0, height = 0] = values.slice(
        index,
        index + 4,
      );
      out.push({ x, y, width, height });
    }
    return out;
  }

  private tick(): boolean {
    const result = JSON.parse(
      this.core.animations(JSON.stringify({ op: "tick", time: this.time })),
    ) as { flags: number };
    if ((result.flags & 2) === 0) return false;
    pumpEvents();
    return true;
  }

  settle(): void {
    let rounds = 0;
    do {
      flushSync();
      flush();
      rounds += 1;
    } while (
      (this.loadImages() || this.tick() || this.natives.step()) &&
      rounds < SETTLE_ROUNDS
    );
  }

  now(): number {
    return this.time;
  }

  stats(): CoreStats {
    this.core.frame();
    return this.core.stats();
  }

  advance(milliseconds: number): void {
    const end = this.time + milliseconds;
    do {
      this.time = Math.min(end, this.time + FRAME);
      this.settle();
    } while (this.time < end);
  }

  find(isMatch: (element: SNElement) => boolean): SNElement {
    for (const element of elements(body)) {
      if (isMatch(element)) return element;
    }
    throw new Error("no matching element");
  }

  elements(): Generator<SNElement> {
    return elements(body);
  }

  byTag(tag: string): SNElement {
    return this.find((element) => element.tag === tag);
  }

  byText(text: string): SNElement {
    return this.find((element) => textOf(element).trim() === text);
  }

  text(element: SNElement = body): string {
    return textOf(element);
  }

  rect(element: SNElement): Rect {
    this.settle();
    const [x = 0, y = 0, width = 0, height = 0] =
      this.core.rect(element.nodeId) ?? [];
    return { x, y, width, height };
  }

  rects(element: SNElement): Array<Rect> {
    this.settle();
    return this.fragments(element.nodeId);
  }

  textRects(element: SNElement): Array<Rect> {
    this.settle();
    const out: Array<Rect> = [];
    for (const child of element.childNodes) {
      if (child instanceof SNElement || child.kind !== "text") continue;
      out.push(...this.fragments(child.nodeId));
    }
    return out;
  }

  style(element: SNElement, property: string): string | null {
    this.settle();
    return this.core.computed(element.nodeId, property);
  }

  pseudo(element: SNElement, tag: string): number | null {
    this.settle();
    return this.core.pseudo(element.nodeId, tag) ?? null;
  }

  pointer(element: SNElement, type: string): void {
    activate(element, type);
    this.settle();
  }

  click(element: SNElement): void {
    activate(element, "pointerdown");
    activate(element, "pointerup");
    activate(element, "click");
    this.settle();
  }

  drag(element: SNElement, path: Array<Point>): void {
    const [first, ...rest] = path;
    activate(element, "pointerdown", first);
    for (const point of rest) activate(element, "pointermove", point);
    activate(element, "pointerup", rest.at(-1) ?? first);
    this.settle();
  }

  focused(): SNElement {
    return activeElement();
  }

  type(element: SNElement, text: string): void {
    emulateTyping(element, text, () => {
      this.settle();
    });
  }

  press(element: SNElement, key: string): boolean {
    const isDefault = shouldInsertKey(element.nodeId, key);
    this.settle();
    return isDefault;
  }

  keyboard(inset: number): void {
    keyboardChanged(inset);
    this.settle();
  }

  blur(): void {
    hostFocused(-1);
    this.settle();
  }

  scroll(element: SNElement, x: number, y: number): void {
    this.settle();
    this.scrollTo(element === body ? html.nodeId : element.nodeId, x, y);
    this.settle();
  }

  scrollState(element: SNElement): {
    axes: number;
    contentWidth: number;
    contentHeight: number;
    x: number;
    y: number;
  } {
    this.settle();
    const state = this.core.scroll(element.nodeId) ?? [];
    return {
      axes: state[0] ?? 0,
      contentWidth: state[1] ?? 0,
      contentHeight: state[2] ?? 0,
      x: state[5] ?? 0,
      y: state[6] ?? 0,
    };
  }

  surfaces(): Array<HeadlessNative> {
    this.settle();
    return this.natives.presented();
  }

  dismiss(reason = "outside"): boolean {
    const top = this.natives.top();
    if (top == null) throw new Error("nothing is presented");
    const isDismissed = this.natives.dismiss(top.handle, reason);
    this.settle();
    return isDismissed;
  }

  select(id: string): void {
    const top = this.natives.top();
    if (top?.name !== "menu") throw new Error("no menu is open");
    this.natives.select(top.handle, id);
    this.settle();
  }

  openMenu(anchor: SNElement): void {
    for (const view of this.natives.views.values()) {
      if (view.name !== "menu" || view.props.anchor !== anchor.nodeId) continue;
      this.natives.open(view.handle);
      this.settle();
      return;
    }
    throw new Error("no context menu is attached");
  }

  tapAt(x: number, y: number, surface?: SNElement): SNElement | null {
    this.settle();
    const id =
      surface == null
        ? this.core.hitTest(x, y)
        : this.core.hitTestSurface(surface.nodeId, x, y);
    for (const element of elements(html)) {
      if (element.nodeId !== id) continue;
      this.click(element);
      return element;
    }
    return null;
  }

  a11y(): AXNode {
    this.settle();
    const root = tree(decode(this.core.a11yTree(), roles));
    if (root == null) throw new Error("the accessibility tree has no root");
    return root;
  }

  a11yChanges(): AXUpdate {
    this.settle();
    return decode(this.core.a11yChanges(), roles);
  }

  focusOrder(): Array<SNElement> {
    this.settle();
    const out: Array<SNElement> = [];
    for (const id of this.core.a11yFocusOrder()) {
      const element = elementById(id);
      if (element != null) out.push(element);
    }
    return out;
  }

  act(
    target: SNElement | number,
    action: AXAction | "escape",
    value?: string,
  ): boolean {
    this.settle();
    const isDone = didPerformAction(
      typeof target === "number" ? target : target.nodeId,
      action,
      value,
    );
    this.settle();
    return isDone;
  }

  tab(isBackward = false): boolean {
    this.settle();
    const isDone = didTabFocus(isBackward);
    this.settle();
    return isDone;
  }

  finishShare(isDone: boolean): void {
    const share = this.shares.shift();
    if (share != null) nativeHost()?.shared?.(share.id, isDone);
  }

  resize(viewport: Viewport): void {
    const { width, height } = this.viewport;
    this.viewport = viewport;
    this.core.setViewport(viewport);
    if (viewport.width === width && viewport.height === height) return;
    this.settle();
    viewportResized();
  }

  setScale(scale: number): void {
    this.viewport = { ...this.viewport, scale };
    this.core.setViewport(this.viewport);
    this.web.setScale(scale);
    this.settle();
  }

  async destroy(): Promise<void> {
    this.workers.close();
    await unmount(this.instance);
    this.settle();
    for (const handle of this.natives.views.keys())
      this.natives.call(handle, "", "destroy", "");
  }
}

export function render(component: Component, options?: Options): Headless {
  return new Headless(component, options);
}

export { walk } from "./a11y.ts";
export type { AXNode, Rect } from "./a11y.ts";
export { installWindow } from "./dom/window.ts";
export { HeadlessData } from "./headless-data.ts";
export type {
  HeadlessCall,
  HeadlessView,
  ModuleStub,
} from "./headless-natives.ts";
export type {
  HeadlessBubble,
  HeadlessFile,
  HeadlessPick,
} from "./headless-web.ts";
export type { SNElement as HeadlessElement } from "./renderer.ts";
