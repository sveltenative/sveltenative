import { createRenderer } from "svelte/renderer";

export type Backend = {
  apply: (words: Uint32Array, strings: Array<string>) => void;
};

const OP = {
  createElement: 1,
  createText: 2,
  createComment: 3,
  createFragment: 4,
  insert: 5,
  remove: 6,
  setText: 7,
  setAttribute: 8,
  removeAttribute: 9,
  setState: 10,
  addSheet: 11,
  removeSheet: 12,
  destroy: 13,
} as const;

const NONE = 0xff_ff_ff_ff;

export type Flushed = { words: number; strings: number; milliseconds: number };
export type SNParent = SNElement | SNFragment;
export type SNChild = SNElement | SNText | SNComment;

abstract class SNNode {
  readonly id: number;
  parent: SNParent | null = null;
  next: SNChild | null = null;
  prev: SNChild | null = null;
  isDestroyed = false;

  constructor(id: number) {
    this.id = id;
  }
}

abstract class SNContainer extends SNNode {
  first: SNChild | null = null;
  last: SNChild | null = null;

  *children(): Generator<SNChild> {
    let child = this.first;
    while (child != null) {
      const { next } = child;
      yield child;
      child = next;
    }
  }
}

type Listener = {
  handler: (event: SNEvent) => void;
  isCapture: boolean;
  isOnce: boolean;
};

export class SNElement extends SNContainer {
  readonly kind = "element";
  readonly tag: string;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Array<Listener>>();

  constructor(id: number, tag: string) {
    super(id);
    this.tag = tag;
  }
}

export class SNFragment extends SNContainer {
  readonly kind = "fragment";
}

export class SNText extends SNNode {
  readonly kind = "text";
  data: string;

  constructor(id: number, data: string) {
    super(id);
    this.data = data;
  }
}

export class SNComment extends SNNode {
  readonly kind = "comment";
  data: string;

  constructor(id: number, data: string) {
    super(id);
    this.data = data;
  }
}

class Bridge {
  private words: Array<number> = [];
  private strings: Array<string> = [];
  private backend: Backend | null = null;
  private isScheduled = false;
  private nextId = 2;
  private nextSheet = 1;
  private readonly detached = new Set<SNChild>();
  private readonly sheets = new Map<string, number>();
  private readonly elements = new Map<number, SNElement>();
  readonly flushListeners = new Set<(flushed: Flushed) => void>();

  private forget(node: SNChild): void {
    node.isDestroyed = true;
    if (!(node instanceof SNElement)) {
      return;
    }

    this.elements.delete(node.id);
    for (const child of node.children()) this.forget(child);
  }

  id(): number {
    return this.nextId++;
  }

  string(value: string): number {
    this.strings.push(value);
    return this.strings.length - 1;
  }

  emit(...op: Array<number>): void {
    for (const word of op) this.words.push(word);
    if (this.isScheduled) return;
    this.isScheduled = true;
    queueMicrotask(() => this.flush());
  }

  connect(backend: Backend): void {
    this.backend = backend;
    this.words = [];
    this.strings = [];
    for (const [css, id] of this.sheets)
      this.emit(OP.addSheet, id, this.string(css));
    this.flush();
  }

  register(element: SNElement): SNElement {
    this.elements.set(element.id, element);
    return element;
  }

  element(id: number): SNElement | undefined {
    return this.elements.get(id);
  }

  removed(node: SNChild): void {
    this.detached.add(node);
  }

  inserted(node: SNChild): void {
    this.detached.delete(node);
  }

  addSheet(css: string): number {
    const known = this.sheets.get(css);
    if (known != null) return known;
    const id = this.nextSheet++;
    this.sheets.set(css, id);
    this.emit(OP.addSheet, id, this.string(css));
    return id;
  }

  removeSheet(id: number): void {
    for (const [css, sheet] of this.sheets) {
      if (sheet === id) this.sheets.delete(css);
    }
    this.emit(OP.removeSheet, id);
  }

  flush(): void {
    this.isScheduled = false;
    for (const node of this.detached) {
      if (node.parent != null) {
        continue;
      }

      this.forget(node);
      this.words.push(OP.destroy, node.id);
    }
    this.detached.clear();
    if (this.backend == null || this.words.length === 0) return;
    const words = new Uint32Array(this.words);
    const { strings } = this;
    this.words = [];
    this.strings = [];
    const start = performance.now();
    this.backend.apply(words, strings);
    const flushed = {
      words: words.length,
      strings: strings.length,
      milliseconds: performance.now() - start,
    };
    for (const listener of this.flushListeners) listener(flushed);
  }
}

const bridge = new Bridge();

export function connect(backend: Backend): void {
  bridge.connect(backend);
}

export function elementById(id: number): SNElement | undefined {
  return bridge.element(id);
}

export function flush(): void {
  bridge.flush();
}

export function onFlush(listener: (flushed: Flushed) => void): () => void {
  bridge.flushListeners.add(listener);
  return () => bridge.flushListeners.delete(listener);
}

export function addStyle(css: string): number {
  return bridge.addSheet(css);
}

export function removeStyle(id: number): void {
  bridge.removeSheet(id);
}

export function setState(element: SNElement, flags: number): void {
  bridge.emit(OP.setState, element.id, flags);
}

export const html = bridge.register(new SNElement(0, "html"));
export const body = bridge.register(new SNElement(1, "body"));
html.first = body;
html.last = body;
body.parent = html;

function detach(node: SNChild): void {
  const { parent } = node;
  if (parent == null) return;
  if (node.prev == null) parent.first = node.next;
  else node.prev.next = node.next;
  if (node.next == null) parent.last = node.prev;
  else node.next.prev = node.prev;
  node.parent = null;
  node.next = null;
  node.prev = null;
}

function attach(parent: SNParent, node: SNChild, anchor: SNChild | null): void {
  if (node.isDestroyed)
    throw new Error(
      `node ${node.id} was destroyed and cannot be inserted again`,
    );
  detach(node);
  bridge.inserted(node);
  const prev = anchor == null ? parent.last : anchor.prev;
  node.parent = parent;
  node.prev = prev;
  node.next = anchor;
  if (prev == null) parent.first = node;
  else prev.next = node;
  if (anchor == null) parent.last = node;
  else anchor.prev = node;
}

function attributeText(value: unknown): string | null {
  switch (typeof value) {
    case "string": {
      return value;
    }
    case "number":
    case "bigint": {
      return String(value);
    }
    case "boolean": {
      return value ? "" : null;
    }
    default: {
      return null;
    }
  }
}

export class SNEvent {
  private stopState = 0;
  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly detail: unknown;
  readonly timeStamp = performance.now();
  target: SNElement | null = null;
  currentTarget: SNElement | null = null;
  eventPhase = 0;
  defaultPrevented = false;

  constructor(
    type: string,
    init: { bubbles?: boolean; cancelable?: boolean; detail?: unknown } = {},
  ) {
    this.type = type;
    this.bubbles = init.bubbles ?? false;
    this.cancelable = init.cancelable ?? false;
    this.detail = init.detail;
  }

  preventDefault(): void {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.stopState = Math.max(this.stopState, 1);
  }

  stopImmediatePropagation(): void {
    this.stopState = 2;
  }

  isPropagationStopped(): boolean {
    return this.stopState > 0;
  }

  isImmediatePropagationStopped(): boolean {
    return this.stopState > 1;
  }
}

function removeListener(
  element: SNElement,
  type: string,
  handler: unknown,
  isCapture: boolean,
): void {
  const listeners = element.listeners.get(type);
  if (listeners == null) return;
  const index = listeners.findIndex(
    (listener) =>
      listener.handler === handler && listener.isCapture === isCapture,
  );
  if (index !== -1) listeners.splice(index, 1);
}

function invoke(
  element: SNElement,
  event: SNEvent,
  phase: "capture" | "target" | "bubble",
): void {
  const listeners = element.listeners.get(event.type);
  if (listeners == null) return;
  event.currentTarget = element;
  for (const listener of listeners) {
    if (phase === "capture" && !listener.isCapture) continue;
    if (phase === "bubble" && listener.isCapture) continue;
    if (listener.isOnce)
      removeListener(element, event.type, listener.handler, listener.isCapture);
    listener.handler.call(element, event);
    if (event.isImmediatePropagationStopped()) return;
  }
}

const FORM_CONTROLS = new Set([
  "button",
  "input",
  "select",
  "textarea",
  "option",
  "optgroup",
  "fieldset",
]);

export function activate(target: SNElement, type: string): SNEvent | null {
  if (FORM_CONTROLS.has(target.tag) && target.attributes.has("disabled"))
    return null;
  const event = new SNEvent(type, { bubbles: true, cancelable: true });
  dispatch(target, event);
  return event;
}

export function dispatch(target: SNElement, event: SNEvent): void {
  event.target = target;
  const path: Array<SNElement> = [];
  let current: SNParent | null = target.parent;
  while (current instanceof SNElement) {
    path.push(current);
    current = current.parent;
  }
  event.eventPhase = 1;
  for (const element of path.toReversed()) {
    if (event.isPropagationStopped()) break;
    invoke(element, event, "capture");
  }
  event.eventPhase = 2;
  if (!event.isPropagationStopped()) invoke(target, event, "target");
  event.eventPhase = 3;
  for (const element of path) {
    if (!event.bubbles || event.isPropagationStopped()) break;
    invoke(element, event, "bubble");
  }
  event.eventPhase = 0;
  event.currentTarget = null;
}

function listenerOptions(options: unknown): {
  isCapture: boolean;
  isOnce: boolean;
} {
  if (typeof options === "boolean")
    return { isCapture: options, isOnce: false };
  if (typeof options === "object" && options != null) {
    return {
      isCapture: "capture" in options && options.capture === true,
      isOnce: "once" in options && options.once === true,
    };
  }
  return { isCapture: false, isOnce: false };
}

export default createRenderer<{
  fragment: SNFragment;
  element: SNElement;
  text: SNText;
  comment: SNComment;
}>({
  createFragment() {
    const fragment = new SNFragment(bridge.id());
    bridge.emit(OP.createFragment, fragment.id);
    return fragment;
  },
  createElement(name) {
    const element = bridge.register(new SNElement(bridge.id(), name));
    bridge.emit(OP.createElement, element.id, bridge.string(name));
    return element;
  },
  createText(data) {
    const text = new SNText(bridge.id(), data);
    bridge.emit(OP.createText, text.id, bridge.string(data));
    return text;
  },
  createComment(data) {
    const comment = new SNComment(bridge.id(), data);
    bridge.emit(OP.createComment, comment.id);
    return comment;
  },
  getNodeType(node) {
    return node.kind;
  },
  getText(node) {
    return node.data;
  },
  setText(node, text) {
    if (node.data === text) return;
    node.data = text;
    bridge.emit(OP.setText, node.id, bridge.string(text));
  },
  getAttribute(element, name) {
    return element.attributes.get(name) ?? null;
  },
  setAttribute(element, name, value: unknown) {
    const text = attributeText(value);
    if (text == null) {
      element.attributes.delete(name);
      bridge.emit(OP.removeAttribute, element.id, bridge.string(name));
    } else {
      element.attributes.set(name, text);
      bridge.emit(
        OP.setAttribute,
        element.id,
        bridge.string(name),
        bridge.string(text),
      );
    }
  },
  removeAttribute(element, name) {
    element.attributes.delete(name);
    bridge.emit(OP.removeAttribute, element.id, bridge.string(name));
  },
  hasAttribute(element, name) {
    return element.attributes.has(name);
  },
  getFirstChild(node) {
    return node.first;
  },
  getLastChild(node) {
    return node.last;
  },
  getNextSibling(node) {
    return node.next;
  },
  getParent(node) {
    return node.parent;
  },
  insert(parent, node, anchor) {
    if (node instanceof SNFragment) {
      for (const child of node.children()) attach(parent, child, anchor);
    } else {
      attach(parent, node, anchor);
    }
    bridge.emit(OP.insert, parent.id, node.id, anchor?.id ?? NONE);
  },
  remove(node) {
    detach(node);
    bridge.removed(node);
    bridge.emit(OP.remove, node.id);
  },
  addEventListener(element, type, handler: unknown, options: unknown) {
    if (typeof handler !== "function") return;
    const listeners = element.listeners.get(type) ?? [];
    listeners.push({
      handler: handler as (event: SNEvent) => void,
      ...listenerOptions(options),
    });
    element.listeners.set(type, listeners);
  },
  removeEventListener(element, type, handler: unknown, options: unknown) {
    removeListener(element, type, handler, listenerOptions(options).isCapture);
  },
});
