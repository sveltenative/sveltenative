import { createRenderer } from "svelte/renderer";
import type { Host } from "./host.ts";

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
  setNaturalSize: 14,
} as const;

const NONE = 0xff_ff_ff_ff;

export type Flushed = { words: number; strings: number; milliseconds: number };
export type DOMRectLike = {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
};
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

const NOT_TEXT = new Set([
  "checkbox",
  "radio",
  "hidden",
  "button",
  "submit",
  "reset",
  "image",
  "file",
  "color",
  "range",
]);

const connection: { host: Host | null } = { host: null };

const FORM_CONTROLS = new Set([
  "button",
  "input",
  "select",
  "textarea",
  "option",
  "optgroup",
  "fieldset",
]);

const focus: { element: SNElement | null; isEdited: boolean } = {
  element: null,
  isEdited: false,
};

const BODY_ID = 1;

export function nativeHost(): Host | null {
  return connection.host;
}

export class SNElement extends SNContainer {
  readonly kind = "element";
  readonly tag: string;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Array<Listener>>();
  scrollPosition = { x: 0, y: 0 };
  naturalWidth = 0;
  naturalHeight = 0;
  complete = true;
  currentSrc = "";

  constructor(id: number, tag: string) {
    super(id);
    this.tag = tag;
  }

  get src(): string {
    const src = this.attributes.get("src") ?? "";
    return src === "" ? "" : resolveURL(src);
  }

  set src(next: string) {
    writeAttribute(this, "src", next);
  }

  get isConnected(): boolean {
    return isConnected(this);
  }

  getBoundingClientRect(): DOMRectLike {
    const [x = 0, y = 0, width = 0, height = 0] =
      nativeHost()?.rect?.(this.id) ?? [];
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

  get type(): string {
    const fallback =
      this.tag === "input" ? "text" : this.tag === "button" ? "submit" : "";
    return (this.attributes.get("type") ?? fallback).toLowerCase();
  }

  get value(): string {
    return this.attributes.get("value") ?? "";
  }

  set value(next: string) {
    writeAttribute(this, "value", next);
  }

  get checked(): boolean {
    return this.attributes.has("checked");
  }

  set checked(next: boolean) {
    writeAttribute(this, "checked", next ? "" : null);
  }

  get disabled(): boolean {
    return FORM_CONTROLS.has(this.tag) && this.attributes.has("disabled");
  }

  get form(): SNElement | null {
    const owner = this.attributes.get("form");
    if (owner != null) {
      const found = byId(owner);
      return found?.tag === "form" ? found : null;
    }
    return closest(this, (element) => element.tag === "form");
  }

  get isTextControl(): boolean {
    return (
      this.tag === "textarea" ||
      (this.tag === "input" && !NOT_TEXT.has(this.type))
    );
  }

  get scrollTop(): number {
    return this.scrollPosition.y;
  }

  set scrollTop(y: number) {
    this.scrollTo(this.scrollPosition.x, y);
  }

  get scrollLeft(): number {
    return this.scrollPosition.x;
  }

  set scrollLeft(x: number) {
    this.scrollTo(x, this.scrollPosition.y);
  }

  scrollTo(x: number | { left?: number; top?: number } = {}, y = 0): void {
    const target =
      typeof x === "number"
        ? { x, y }
        : {
            x: x.left ?? this.scrollPosition.x,
            y: x.top ?? this.scrollPosition.y,
          };
    const scroller = scrollerOf(this);
    const host = nativeHost();
    if (host?.scrollTo == null) {
      scroller.scrollPosition = target;
      return;
    }
    host.scrollTo(
      scroller.id === BODY_ID ? 0 : scroller.id,
      target.x,
      target.y,
    );
  }

  focus(): void {
    focusElement(this, false);
  }

  blur(): void {
    if (focus.element === this) focusElement(null, false);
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

const layoutListeners = new Set<() => void>();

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
    for (const node of this.detached) this.forget(node);
    this.detached.clear();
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
    for (const listener of layoutListeners) listener();
  }
}

export function onLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
}

const bridge = new Bridge();

export function connect(backend: Host): void {
  connection.host = backend;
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
export const body = bridge.register(new SNElement(BODY_ID, "body"));
html.first = body;
html.last = body;
body.parent = html;

function scrollerOf(element: SNElement): SNElement {
  return element === body ? html : element;
}

function* descendants(root: SNParent): Generator<SNElement> {
  for (const child of root.children()) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* descendants(child);
  }
}

function byId(id: string): SNElement | null {
  for (const element of descendants(html)) {
    if (element.attributes.get("id") === id) return element;
  }
  return null;
}

function closest(
  element: SNElement,
  isMatch: (element: SNElement) => boolean,
): SNElement | null {
  let current: SNParent | null = element;
  while (current instanceof SNElement) {
    if (isMatch(current)) return current;
    current = current.parent;
  }
  return null;
}

function isInside(ancestor: SNParent, node: SNChild | null): boolean {
  let current: SNParent | SNChild | null = node;
  while (current != null) {
    if (current === ancestor) return true;
    current = current.parent;
  }
  return false;
}

function isConnected(element: SNElement): boolean {
  return isInside(html, element) || element === html;
}

function writeAttribute(
  element: SNElement,
  name: string,
  text: string | null,
): void {
  if (text == null) {
    if (!element.attributes.has(name)) return;
    element.attributes.delete(name);
    bridge.emit(OP.removeAttribute, element.id, bridge.string(name));
    return;
  }
  if (element.attributes.get(name) === text) return;
  element.attributes.set(name, text);
  if (name === "src" && element.tag === "img") element.complete = text === "";
  bridge.emit(
    OP.setAttribute,
    element.id,
    bridge.string(name),
    bridge.string(text),
  );
}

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

const BOOLEAN_ATTRIBUTES = new Set([
  "allowfullscreen",
  "async",
  "autofocus",
  "autoplay",
  "checked",
  "controls",
  "default",
  "defer",
  "disabled",
  "formnovalidate",
  "hidden",
  "inert",
  "ismap",
  "loop",
  "multiple",
  "muted",
  "nomodule",
  "novalidate",
  "open",
  "playsinline",
  "readonly",
  "required",
  "reversed",
  "selected",
]);

function attributeText(name: string, value: unknown): string | null {
  switch (typeof value) {
    case "string": {
      return value;
    }
    case "number":
    case "bigint": {
      return String(value);
    }
    case "boolean": {
      if (!BOOLEAN_ATTRIBUTES.has(name)) return String(value);
      return value ? "" : null;
    }
    default: {
      return null;
    }
  }
}

type EventInit = {
  bubbles?: boolean;
  cancelable?: boolean;
  detail?: unknown;
  key?: string;
  data?: string | null;
  inputType?: string;
  relatedTarget?: SNElement | null;
  submitter?: SNElement | null;
};

export class SNEvent {
  private stopState = 0;
  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly detail: unknown;
  readonly timeStamp = performance.now();
  readonly key: string | undefined;
  readonly code: string | undefined;
  readonly data: string | null;
  readonly inputType: string | undefined;
  readonly relatedTarget: SNElement | null;
  readonly submitter: SNElement | null;
  readonly isComposing = false;
  readonly isTrusted = true;
  target: SNElement | null = null;
  currentTarget: SNElement | null = null;
  eventPhase = 0;
  defaultPrevented = false;

  constructor(type: string, init: EventInit = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? false;
    this.cancelable = init.cancelable ?? false;
    this.detail = init.detail;
    this.key = init.key;
    this.code = init.key;
    this.data = init.data ?? null;
    this.inputType = init.inputType;
    this.relatedTarget = init.relatedTarget ?? null;
    this.submitter = init.submitter ?? null;
  }

  get srcElement(): SNElement | null {
    return this.target;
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

const FOCUS = 4;
const FOCUS_VISIBLE = 8;
const LABELABLE = new Set([
  "button",
  "input",
  "meter",
  "output",
  "progress",
  "select",
  "textarea",
]);

export function activeElement(): SNElement {
  return focus.element ?? body;
}

function isFocusable(element: SNElement): boolean {
  if (element.disabled || !isConnected(element)) return false;
  if (element.attributes.has("tabindex")) return true;
  switch (element.tag) {
    case "input": {
      return element.type !== "hidden";
    }
    case "textarea":
    case "select":
    case "button": {
      return true;
    }
    case "a": {
      return element.attributes.has("href");
    }
    default: {
      return false;
    }
  }
}

function fire(target: SNElement, type: string, init: EventInit = {}): SNEvent {
  const event = new SNEvent(type, init);
  dispatch(target, event);
  return event;
}

function commitChange(element: SNElement): void {
  if (!element.isTextControl || !focus.isEdited) return;
  focus.isEdited = false;
  fire(element, "change", { bubbles: true });
}

function focusElement(next: SNElement | null, isFromHost: boolean): void {
  if (next != null && !isFocusable(next)) return;
  if (next === focus.element) return;
  const previous = focus.element;
  const host = nativeHost();
  if (previous != null) {
    commitChange(previous);
    focus.element = null;
    bridge.emit(OP.setState, previous.id, 0);
    if (!isFromHost && previous.isTextControl && next?.isTextControl !== true)
      host?.blur?.(previous.id);
    fire(previous, "blur", { relatedTarget: next });
    fire(previous, "focusout", { bubbles: true, relatedTarget: next });
  }
  if (next == null || focus.element != null) return;
  focus.element = next;
  focus.isEdited = false;
  bridge.emit(
    OP.setState,
    next.id,
    FOCUS | (next.isTextControl ? FOCUS_VISIBLE : 0),
  );
  if (!isFromHost && next.isTextControl) host?.focus?.(next.id);
  fire(next, "focus", { relatedTarget: previous });
  fire(next, "focusin", { bubbles: true, relatedTarget: previous });
}

function labeledControl(label: SNElement): SNElement | null {
  const target = label.attributes.get("for");
  if (target != null) {
    const found = byId(target);
    return found != null && LABELABLE.has(found.tag) ? found : null;
  }
  for (const element of descendants(label)) {
    if (LABELABLE.has(element.tag) && element.type !== "hidden") return element;
  }
  return null;
}

function hasActivation(element: SNElement): boolean {
  switch (element.tag) {
    case "input": {
      return ["checkbox", "radio", "submit", "reset", "image"].includes(
        element.type,
      );
    }
    case "button":
    case "label": {
      return true;
    }
    default: {
      return false;
    }
  }
}

function radioGroup(radio: SNElement): Array<SNElement> {
  const name = radio.attributes.get("name");
  if (name == null || name === "") return [radio];
  const form = radio.form;
  const root: SNParent = form ?? html;
  return [...descendants(root)].filter(
    (element) =>
      element.tag === "input" &&
      element.type === "radio" &&
      element.attributes.get("name") === name &&
      element.form === form,
  );
}

function submitButtons(form: SNElement): Array<SNElement> {
  return [...descendants(html)].filter(
    (element) =>
      element.form === form &&
      ((element.tag === "button" && element.type === "submit") ||
        (element.tag === "input" &&
          (element.type === "submit" || element.type === "image"))),
  );
}

function submit(form: SNElement, submitter: SNElement | null): void {
  fire(form, "submit", { bubbles: true, cancelable: true, submitter });
}

function reset(form: SNElement): void {
  if (fire(form, "reset", { bubbles: true, cancelable: true }).defaultPrevented)
    return;
  for (const element of descendants(html)) {
    if (element.form !== form) continue;
    if (element.isTextControl) element.value = "";
    if (element.type === "checkbox" || element.type === "radio")
      element.checked = false;
  }
}

type Toggle = { isChanged: boolean; restore: () => void };

function toggle(activator: SNElement | null): Toggle | null {
  if (activator?.tag !== "input") return null;
  if (activator.type === "checkbox") {
    const wasChecked = activator.checked;
    activator.checked = !wasChecked;
    return {
      isChanged: true,
      restore: () => {
        activator.checked = wasChecked;
      },
    };
  }
  if (activator.type !== "radio") return null;
  const group = radioGroup(activator);
  const previous = group.find((element) => element.checked) ?? null;
  for (const element of group) element.checked = element === activator;
  return {
    isChanged: previous !== activator,
    restore: () => {
      for (const element of group) element.checked = element === previous;
    },
  };
}

function activateAfterClick(activator: SNElement, target: SNElement): void {
  if (activator.tag === "label") {
    const control = labeledControl(activator);
    if (control == null || isInside(control, target)) return;
    if (control.isTextControl) focusElement(control, false);
    else click(control);
    return;
  }
  const form = activator.form;
  if (form == null || activator.disabled) return;
  if (activator.type === "submit" || activator.type === "image")
    submit(form, activator);
  else if (activator.type === "reset") reset(form);
}

function click(target: SNElement): SNEvent | null {
  if (target.disabled) return null;
  const activator = closest(target, hasActivation);
  const toggled = toggle(activator);
  const event = new SNEvent("click", { bubbles: true, cancelable: true });
  dispatch(target, event);
  if (event.defaultPrevented) {
    toggled?.restore();
    return event;
  }
  if (activator == null) return event;
  if (toggled?.isChanged === true) {
    fire(activator, "input", { bubbles: true });
    fire(activator, "change", { bubbles: true });
  } else if (toggled == null) {
    activateAfterClick(activator, target);
  }
  return event;
}

export function activate(target: SNElement, type: string): SNEvent | null {
  if (type !== "click") {
    if (target.disabled) return null;
    return fire(target, type, { bubbles: true, cancelable: true });
  }
  if (target.disabled) return null;
  const focusable = closest(target, isFocusable);
  const label = closest(target, (element) => element.tag === "label");
  const isOwnLabel =
    focusable == null &&
    label != null &&
    focus.element != null &&
    labeledControl(label) === focus.element;
  if (!isOwnLabel && (focusable == null || !isInside(focusable, focus.element)))
    focusElement(focusable, false);
  return click(target);
}

function implicitSubmit(input: SNElement): void {
  const form = input.form;
  if (form == null) return;
  const [button] = submitButtons(form);
  if (button != null) {
    click(button);
    return;
  }
  const fields = [...descendants(html)].filter(
    (element) =>
      element.form === form && element.tag === "input" && element.isTextControl,
  );
  if (fields.length <= 1) submit(form, null);
}

export function hostInput(id: number, value: string): void {
  const element = bridge.element(id);
  if (element == null) return;
  element.value = value;
  if (element === focus.element) focus.isEdited = true;
  fire(element, "input", {
    bubbles: true,
    inputType: "insertText",
    data: null,
  });
}

export function shouldInsertKey(id: number, key: string): boolean {
  const element = bridge.element(id);
  if (element == null) return true;
  const down = fire(element, "keydown", {
    bubbles: true,
    cancelable: true,
    key,
  });
  let isDefault = !down.defaultPrevented;
  if (isDefault && key === "Enter" && element.tag === "input") {
    isDefault = false;
    if (element.isTextControl) {
      commitChange(element);
      implicitSubmit(element);
    }
  }
  fire(element, "keyup", { bubbles: true, cancelable: true, key });
  return isDefault;
}

export function emulateTyping(
  element: SNElement,
  text: string,
  settle: () => void,
): void {
  if (focus.element !== element) hostFocused(element.id);
  const [first = "", ...rest] = text.split("\n");
  if (first !== "") hostInput(element.id, element.value + first);
  for (const segment of rest) {
    settle();
    const isDefault = shouldInsertKey(element.id, "Enter");
    settle();
    if (isDefault && element.tag === "textarea")
      hostInput(element.id, `${element.value}\n`);
    if (segment !== "") hostInput(element.id, element.value + segment);
  }
  settle();
}

export function clear(): void {
  focus.element = null;
  for (const child of body.children()) {
    detach(child);
    bridge.removed(child);
    bridge.emit(OP.remove, child.id);
  }
  bridge.flush();
}

export function hostFocused(id: number): void {
  focusElement(id < 0 ? null : (bridge.element(id) ?? null), true);
}

function resolveURL(url: string): string {
  const base = nativeHost()?.baseURL;
  if (base == null) return url;
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

export function hostLoaded(id: number, width: number, height: number): void {
  const element = bridge.element(id);
  if (element == null) return;
  element.naturalWidth = width;
  element.naturalHeight = height;
  element.complete = true;
  element.currentSrc = element.src;
  bridge.emit(OP.setNaturalSize, id, Math.round(width), Math.round(height));
  fire(element, "load");
}

export function hostFailed(id: number): void {
  const element = bridge.element(id);
  if (element == null) return;
  element.naturalWidth = 0;
  element.naturalHeight = 0;
  element.complete = true;
  element.currentSrc = element.src;
  bridge.emit(OP.setNaturalSize, id, 0, 0);
  fire(element, "error");
}

export function hostScrolled(id: number, x: number, y: number): void {
  const element = id === 0 ? html : bridge.element(id);
  if (element == null) return;
  element.scrollPosition = { x, y };
  fire(element, "scroll");
  for (const listener of layoutListeners) listener();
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
    writeAttribute(element, name, attributeText(name, value));
  },
  removeAttribute(element, name) {
    writeAttribute(element, name, null);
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
    if (focus.element != null && isInside(node as SNParent, focus.element)) {
      const lost = focus.element;
      focus.element = null;
      if (lost.isTextControl) nativeHost()?.blur?.(lost.id);
    }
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
