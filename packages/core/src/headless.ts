import type { Component } from "svelte";
import { createRequire } from "node:module";
import { flushSync, mount, unmount } from "svelte";
import renderer, {
  body,
  connect,
  dispatch,
  flush,
  SNElement,
  SNEvent,
} from "./renderer.ts";

export type Viewport = {
  width: number;
  height: number;
  fontScale?: number;
  dark?: boolean;
};
export type Rect = { x: number; y: number; width: number; height: number };

type NativeCore = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
  setViewport: (viewport: Viewport) => void;
  computed: (id: number, property: string) => string | null;
  rect: (id: number) => Array<number> | null;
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

export class Headless {
  private readonly instance: Record<string, unknown>;
  readonly core = new native.Core();

  constructor(component: Component, viewport: Viewport) {
    this.core.setViewport(viewport);
    connect({ apply: (words, strings) => this.core.apply(words, strings) });
    this.instance = mount(component, { target: body, renderer });
    this.settle();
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
    dispatch(
      element,
      new SNEvent("click", { bubbles: true, cancelable: true }),
    );
    this.settle();
  }

  resize(viewport: Viewport): void {
    this.core.setViewport(viewport);
  }

  async destroy(): Promise<void> {
    await unmount(this.instance);
    this.settle();
  }
}

const PHONE: Viewport = { width: 390, height: 844 };

export function render(component: Component, viewport?: Viewport): Headless {
  return new Headless(component, viewport ?? PHONE);
}
