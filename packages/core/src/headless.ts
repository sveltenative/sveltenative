import type { Component } from "svelte";
import { createRequire } from "node:module";
import { flushSync, mount, unmount } from "svelte";
import type { Host, HostStorage } from "./host.ts";
import renderer, {
  activate,
  activeElement,
  body,
  clear,
  connect,
  emulateTyping,
  flush,
  hostFocused,
  hostScrolled,
  html,
  shouldInsertKey,
  SNElement,
} from "./renderer.ts";
import { SNStorage, withPropertyAccess } from "./web/storage.ts";

export type Viewport = {
  width: number;
  height: number;
  fontScale?: number;
  dark?: boolean;
  safeArea?: Array<number>;
};
const PHONE: Viewport = { width: 390, height: 844 };

export type Options = { viewport?: Viewport; storage?: Map<string, string> };
export type Rect = { x: number; y: number; width: number; height: number };

type NativeCore = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
  setViewport: (viewport: Viewport) => void;
  computed: (id: number, property: string) => string | null;
  rect: (id: number) => Array<number> | null;
  setScroll: (id: number, x: number, y: number) => void;
  scroll: (id: number) => Array<number> | null;
};

const native = createRequire(import.meta.url)(
  "../../../crates/node/sveltenative.node",
) as { Core: new () => NativeCore };

function* elements(root: SNElement): Generator<SNElement> {
  for (const child of root.children()) {
    if (!(child instanceof SNElement)) {
      continue;
    }

    yield child;
    yield* elements(child);
  }
}

function textOf(element: SNElement): string {
  let out = "";
  for (const child of element.children()) {
    if (child instanceof SNElement) out += textOf(child);
    else if (child.kind === "text") out += child.data;
  }
  return out;
}

const shared = new native.Core();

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
  readonly core = shared;

  constructor(component: Component, { viewport, storage }: Options = {}) {
    this.core.setViewport(viewport ?? PHONE);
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
      scrollTo: (id, x, y) => {
        this.scrollTo(id, x, y);
      },
    };
    connect(host);
    clear();
    this.instance = mount(component, { target: body, renderer });
    this.settle();
  }

  private scrollTo(id: number, x: number, y: number): void {
    const [, contentWidth = 0, contentHeight = 0, width = 0, height = 0] =
      this.core.scroll(id) ?? [];
    const left = Math.max(0, Math.min(x, contentWidth - width));
    const top = Math.max(0, Math.min(y, contentHeight - height));
    this.core.setScroll(id, left, top);
    hostScrolled(id, left, top);
  }

  settle(): void {
    flushSync();
    flush();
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
      this.core.rect(element.id) ?? [];
    return { x, y, width, height };
  }

  style(element: SNElement, property: string): string | null {
    this.settle();
    return this.core.computed(element.id, property);
  }

  click(element: SNElement): void {
    activate(element, "click");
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
    const isDefault = shouldInsertKey(element.id, key);
    this.settle();
    return isDefault;
  }

  blur(): void {
    hostFocused(-1);
    this.settle();
  }

  scroll(element: SNElement, x: number, y: number): void {
    this.settle();
    this.scrollTo(element === body ? html.id : element.id, x, y);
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
    const state = this.core.scroll(element.id) ?? [];
    return {
      axes: state[0] ?? 0,
      contentWidth: state[1] ?? 0,
      contentHeight: state[2] ?? 0,
      x: state[5] ?? 0,
      y: state[6] ?? 0,
    };
  }

  resize(viewport: Viewport): void {
    this.core.setViewport(viewport);
  }

  async destroy(): Promise<void> {
    await unmount(this.instance);
    this.settle();
  }
}

export function render(component: Component, options?: Options): Headless {
  return new Headless(component, options);
}
