import type { DefaultTreeAdapterMap } from "parse5";
import { defaultTreeAdapter, html as parse5, parseFragment } from "parse5";
import { createRenderer } from "svelte/renderer";
import type { FontFaceSet } from "./dom/fonts.ts";
import type { TreeNode } from "./dom/selection.ts";
import type { CSSStyleDeclaration } from "./dom/style.ts";
import type { Host } from "./host.ts";
import type { Validity } from "./validity.ts";
import type { EventInit } from "./web/events.ts";
import { AttributeMap } from "./dom/attributes.ts";
import {
  keepObserving,
  queueAttribute,
  queueCharacterData,
  queueChildList,
} from "./dom/mutation.ts";
import {
  attachRangeDocument,
  CaretPosition,
  controlSelection,
  directionOf,
  moveCaretToEnd,
  onControlSelection,
  onRangeGeometry,
  queueSelectionChange,
  Range,
  rangesChanged,
  rangesInserted,
  rangesRemoving,
  selectControl,
  Selection,
  selectionHooks,
} from "./dom/selection.ts";
import { inlineStyle } from "./dom/style.ts";
import { installTextSelection } from "./dom/text-selection.ts";
import { DOMTokenList } from "./dom/token-list.ts";
import { windowTarget } from "./dom/window-target.ts";
import {
  rangeState,
  sanitizeValue,
  validate,
  ValidityState,
  valueAsNumber,
} from "./validity.ts";
import { attachChannel, callHost, onHostEvent } from "./web/channel.ts";
import {
  dispatch,
  DOMException,
  Event,
  EventTarget,
  FocusEvent,
  InputEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  resetActivation,
  scroll,
  SnapEvent,
  SubmitEvent,
  Touch,
  TouchEvent,
  userActivation,
  withEventHandlers,
} from "./web/events.ts";
import { File, FileList, FormData } from "./web/form-data.ts";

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
  setBaseURL: 15,
  setTitle: 16,
  setLabel: 17,
} as const;

const NONE = 0xff_ff_ff_ff;
const SIDES = ["top", "right", "bottom", "left"] as const;
const CONTEXT_MENU_STATE = 512;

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

const connection: { host: Host | null } = { host: null };

const layoutListeners = new Set<() => void>();

const VALIDATED_TAGS = new Set([
  "input",
  "select",
  "textarea",
  "button",
  "fieldset",
  "form",
]);
const validated = new Set<SNElement>();
const validation = { isStale: false };

const watched = new Map<string, Set<SNElement>>();

class Bridge {
  private words: Array<number> = [];
  private strings: Array<string> = [];
  private backend: Backend | null = null;
  private isScheduled = false;
  private base: string | null = null;
  private isBaseSynced = false;
  private title: string | null = null;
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

    this.elements.delete(node.nodeId);
    watched.get(node.tag)?.delete(node);
    for (const child of node.nodes()) this.forget(child);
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
    this.schedule();
  }

  schedule(): void {
    if (this.isScheduled) return;
    this.isScheduled = true;
    queueMicrotask(() => this.flush());
  }

  connect(backend: Backend): void {
    this.backend = backend;
    this.words = [];
    this.strings = [];
    this.base = null;
    this.isBaseSynced = false;
    this.title = null;
    for (const node of this.detached) this.forget(node);
    this.detached.clear();
    this.syncBase();
    for (const [css, id] of this.sheets)
      this.emit(OP.addSheet, id, this.string(css));
    this.flush();
  }

  syncBase(): void {
    if (this.isBaseSynced) return;
    this.isBaseSynced = true;
    const base = roots().document.baseURI;
    if (base === this.base) return;
    this.base = base;
    this.emit(OP.setBaseURL, this.string(base));
  }

  register(element: SNElement): SNElement {
    this.elements.set(element.nodeId, element);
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
    this.syncBase();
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
    syncValidity();
    this.isScheduled = false;
    this.isBaseSynced = false;
    for (const node of this.detached) {
      if (node.parent != null) {
        continue;
      }

      this.forget(node);
      this.words.push(OP.destroy, node.nodeId);
    }
    this.detached.clear();
    const { title } = roots().document;
    if (title !== this.title) {
      this.title = title;
      this.words.push(OP.setTitle, this.string(title));
    }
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
    resnap();
  }
}

export function onLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
}

const bridge = new Bridge();

export function connect(backend: Host): void {
  if (connection.host === backend) return;
  connection.host = backend;
  attachChannel(backend);
  for (const child of roots().head.nodes()) detach(child);
  bridge.connect(backend);
  bridge.emit(OP.createElement, roots().head.nodeId, bridge.string("head"));
  bridge.emit(
    OP.insert,
    roots().html.nodeId,
    roots().head.nodeId,
    roots().body.nodeId,
  );
}

export function elementById(id: number): SNElement | undefined {
  return bridge.element(id);
}

export function flush(): void {
  bridge.flush();
}

export function scheduleFlush(): void {
  bridge.schedule();
}

export function setNaturalSize(
  id: number,
  width: number,
  height: number,
): void {
  bridge.emit(OP.setNaturalSize, id, Math.ceil(width), Math.ceil(height));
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

function emitState(element: SNElement): void {
  bridge.emit(
    OP.setState,
    element.nodeId,
    element.focusState | element.validityState | element.listenerState,
  );
}

function setFocusState(element: SNElement, flags: number): void {
  element.focusState = flags;
  emitState(element);
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const COMMENT_NODE = 8;
const DOCUMENT_NODE = 9;
const DOCUMENT_FRAGMENT_NODE = 11;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const SVG_TAGS = new Set([
  "svg",
  "path",
  "g",
  "circle",
  "ellipse",
  "line",
  "polygon",
  "polyline",
  "rect",
  "defs",
  "use",
  "symbol",
  "text",
  "tspan",
  "clipPath",
  "mask",
  "linearGradient",
  "radialGradient",
  "stop",
  "pattern",
  "foreignObject",
]);

type NodeLike = SNChild | string;

function elementChildren(node: SNContainer): Array<SNElement> {
  return [...node.nodes()].filter(
    (child): child is SNElement => child instanceof SNElement,
  );
}

function textOf(node: SNNode): string {
  if (node instanceof SNText) return node.data;
  if (!(node instanceof SNContainer)) return "";
  let text = "";
  for (const child of node.nodes())
    if (!(child instanceof SNComment)) text += textOf(child);
  return text;
}

function toNode(item: NodeLike): SNChild | SNFragment {
  return typeof item === "string" ? createText(item) : item;
}

function convertNodes(items: Array<NodeLike>): Array<SNChild | SNFragment> {
  const nodes = items.map((item) => toNode(item));
  if (nodes.length < 2) return nodes;
  for (const node of nodes)
    if (!(node instanceof SNFragment) && node.parent != null) removeNode(node);
  return nodes;
}

function asChild(node: SNNode): SNChild {
  if (
    node instanceof SNElement ||
    node instanceof SNText ||
    node instanceof SNComment
  )
    return node;
  throw new TypeError("a document fragment cannot be a child node");
}

function asParent(node: unknown, method: string): SNParent {
  if (node instanceof SNElement || node instanceof SNFragment) return node;
  throw new DOMException(
    `Failed to execute '${method}' on 'Node': This node type does not support this method.`,
    "HierarchyRequestError",
  );
}

export abstract class SNNode extends EventTarget {
  static readonly ELEMENT_NODE = ELEMENT_NODE;
  static readonly TEXT_NODE = TEXT_NODE;
  static readonly COMMENT_NODE = COMMENT_NODE;
  static readonly DOCUMENT_NODE = DOCUMENT_NODE;
  static readonly DOCUMENT_FRAGMENT_NODE = DOCUMENT_FRAGMENT_NODE;
  readonly nodeId: number;
  parent: SNParent | null = null;
  next: SNChild | null = null;
  prev: SNChild | null = null;
  isDestroyed = false;
  abstract readonly kind: "element" | "text" | "comment" | "fragment";

  constructor(nodeId: number) {
    super();
    this.nodeId = nodeId;
  }

  get nodeType(): number {
    switch (this.kind) {
      case "element": {
        return ELEMENT_NODE;
      }
      case "text": {
        return TEXT_NODE;
      }
      case "comment": {
        return COMMENT_NODE;
      }
      default: {
        return DOCUMENT_FRAGMENT_NODE;
      }
    }
  }

  get nodeName(): string {
    switch (this.kind) {
      case "text": {
        return "#text";
      }
      case "comment": {
        return "#comment";
      }
      default: {
        return "#document-fragment";
      }
    }
  }

  get parentNode(): SNParent | SNDocument | null {
    return this === (roots().html as SNNode) ? roots().document : this.parent;
  }

  get parentElement(): SNElement | null {
    return this.parent instanceof SNElement ? this.parent : null;
  }

  get nextSibling(): SNChild | null {
    return this.next;
  }

  get previousSibling(): SNChild | null {
    return this.prev;
  }

  get ownerDocument(): SNDocument {
    return roots().document;
  }

  get isConnected(): boolean {
    const node = asChild(this);
    return node === roots().html || isInside(roots().html, node);
  }

  get textContent(): string | null {
    return textOf(this);
  }

  set textContent(value: string | null) {
    if (this instanceof SNText || this instanceof SNComment) {
      this.data = value ?? "";
      return;
    }
    replaceAll(
      asParent(this, "textContent"),
      value == null || value === "" ? [] : [createText(value)],
    );
  }

  get nodeValue(): string | null {
    return this instanceof SNText || this instanceof SNComment
      ? this.data
      : null;
  }

  get firstChild(): SNChild | null {
    return this instanceof SNContainer ? this.first : null;
  }

  get lastChild(): SNChild | null {
    return this instanceof SNContainer ? this.last : null;
  }

  get childNodes(): Array<SNChild> {
    return this instanceof SNContainer ? [...this.nodes()] : [];
  }

  hasChildNodes(): boolean {
    return this.firstChild != null;
  }

  getRootNode(): SNNode | SNDocument {
    if (this.isConnected) return roots().document;
    return this.parent == null ? this : this.parent.getRootNode();
  }

  contains(other: SNNode | null): boolean {
    let current: SNNode | null = other;
    while (current != null) {
      if (current === this) return true;
      current = current.parent;
    }
    return false;
  }

  compareDocumentPosition(other: SNNode): number {
    if (other === this) return 0;
    if (this.contains(other)) return 20;
    if (other.contains(this)) return 10;
    const order = [...nodesInOrder(roots().html)];
    const mine = order.indexOf(this);
    const theirs = order.indexOf(other);
    if (mine === -1 || theirs === -1) return 1 | 32;
    return theirs > mine ? 4 : 2;
  }

  isSameNode(other: SNNode | null): boolean {
    return other === this;
  }

  cloneNode(isDeep = false): SNChild | SNFragment {
    return cloneOf(this, isDeep);
  }

  appendChild<T extends SNChild | SNFragment>(node: T): T {
    insertNode(asParent(this, "appendChild"), node, null);
    return node;
  }

  insertBefore<T extends SNChild | SNFragment>(
    node: T,
    reference: SNChild | null,
  ): T {
    const parent = asParent(this, "insertBefore");
    if (reference != null && reference.parent !== parent)
      throw new DOMException(
        "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
        "NotFoundError",
      );
    insertNode(parent, node, reference);
    return node;
  }

  removeChild<T extends SNChild>(node: T): T {
    if (!(this instanceof SNElement || this instanceof SNFragment))
      throw new DOMException(
        "Failed to execute 'removeChild' on 'Node': This node type does not support this method.",
        "NotFoundError",
      );
    if (!Object.is(node.parent, this))
      throw new DOMException(
        "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.",
        "NotFoundError",
      );
    removeNode(node);
    return node;
  }

  replaceChild<T extends SNChild>(node: SNChild | SNFragment, old: T): T {
    asParent(this, "replaceChild");
    if (!Object.is(old.parent, this))
      throw new DOMException(
        "Failed to execute 'replaceChild' on 'Node': The node to be replaced is not a child of this node.",
        "NotFoundError",
      );
    replaceNode(asParent(this, "replaceChild"), [node], old);
    return old;
  }

  remove(): void {
    if (this.parent != null) removeNode(asChild(this));
  }

  before(...nodes: Array<NodeLike>): void {
    const { parent } = this;
    if (parent == null) return;
    insertNodes(parent, convertNodes(nodes), asChild(this));
  }

  after(...nodes: Array<NodeLike>): void {
    const { parent, next } = this;
    if (parent == null) return;
    insertNodes(parent, convertNodes(nodes), next);
  }

  replaceWith(...nodes: Array<NodeLike>): void {
    const { parent } = this;
    if (parent == null) return;
    replaceNode(parent, convertNodes(nodes), asChild(this));
  }

  override eventParent(): EventTarget | null {
    return this.parentNode;
  }
}

abstract class SNContainer extends SNNode {
  first: SNChild | null = null;
  last: SNChild | null = null;

  *nodes(): Generator<SNChild> {
    let child = this.first;
    while (child != null) {
      const { next } = child;
      yield child;
      child = next;
    }
  }

  get firstElementChild(): SNElement | null {
    return elementChildren(this)[0] ?? null;
  }

  get lastElementChild(): SNElement | null {
    return elementChildren(this).at(-1) ?? null;
  }

  get childElementCount(): number {
    return elementChildren(this).length;
  }

  append(...nodes: Array<NodeLike>): void {
    insertNodes(this as SNParent, convertNodes(nodes), null);
  }

  prepend(...nodes: Array<NodeLike>): void {
    insertNodes(this as SNParent, convertNodes(nodes), this.first);
  }

  replaceChildren(...nodes: Array<NodeLike>): void {
    replaceAll(this as SNParent, convertNodes(nodes));
  }

  querySelector(selector: string): SNElement | null {
    return queryAll(this as SNParent, selector, "querySelector")[0] ?? null;
  }

  querySelectorAll(selector: string): Array<SNElement> {
    return queryAll(this as SNParent, selector, "querySelectorAll");
  }

  getElementsByTagName(name: string): Array<SNElement> {
    return elementsByTag(this as SNParent, name);
  }

  getElementsByClassName(names: string): Array<SNElement> {
    return elementsByClass(this as SNParent, names);
  }
}

function elementsByTag(root: SNParent, name: string): Array<SNElement> {
  const tag = name.toLowerCase();
  return [...descendants(root)].filter(
    (element) => tag === "*" || element.tag.toLowerCase() === tag,
  );
}

function elementsByClass(root: SNParent, names: string): Array<SNElement> {
  const wanted = names.split(/\s+/).filter((name) => name !== "");
  return [...descendants(root)].filter((element) =>
    wanted.every((name) => element.classList.contains(name)),
  );
}

function dataKey(name: string): string {
  return `data-${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

function dataset(element: SNElement): Record<string, string | undefined> {
  return new Proxy<Record<string, string | undefined>>(
    {},
    {
      get: (_, key) =>
        typeof key === "string"
          ? (element.getAttribute(dataKey(key)) ?? undefined)
          : undefined,
      set: (_, key, value: unknown) => {
        if (typeof key === "string")
          element.setAttribute(dataKey(key), String(value));
        return true;
      },
      deleteProperty: (_, key) => {
        if (typeof key === "string") element.removeAttribute(dataKey(key));
        return true;
      },
      has: (_, key) =>
        typeof key === "string" && element.hasAttribute(dataKey(key)),
      ownKeys: () =>
        [...element.attributes.keys()]
          .filter((name) => name.startsWith("data-"))
          .map((name) =>
            name
              .slice(5)
              .replaceAll(/-([a-z])/g, (_, letter: string) =>
                letter.toUpperCase(),
              ),
          ),
      getOwnPropertyDescriptor: (_, key) =>
        typeof key === "string" && element.hasAttribute(dataKey(key))
          ? {
              value: element.getAttribute(dataKey(key)),
              enumerable: true,
              configurable: true,
              writable: true,
            }
          : undefined,
    },
  );
}

function reflect(
  target: object,
  properties: Record<string, "string" | "boolean" | "url" | "length">,
): void {
  for (const [property, kind] of Object.entries(properties)) {
    const attribute = property.toLowerCase();
    Object.defineProperty(target, property, {
      configurable: true,
      get(this: SNElement) {
        const value = this.attributes.get(attribute);
        if (kind === "boolean") return value != null;
        if (kind === "url") return value == null ? "" : resolveURL(value);
        if (kind === "length") {
          const length = /^\s*\d+/.exec(value ?? "")?.[0];
          return length == null ? -1 : Number(length);
        }
        return value ?? "";
      },
      set(this: SNElement, value: unknown) {
        if (kind === "boolean")
          writeAttribute(this, attribute, value === true ? "" : null);
        else writeAttribute(this, attribute, String(value));
      },
    });
  }
}

function urlPart(element: SNElement): URL | null {
  const href = element.attributes.get("href");
  if (href == null) return null;
  try {
    return new URL(href, roots().document.baseURI);
  } catch {
    return null;
  }
}

const SELECTABLE = new Set(["text", "search", "url", "tel", "password"]);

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

export type Animator = {
  animate: (element: SNElement, keyframes: unknown, options: unknown) => object;
  list: (scope: SNElement | null, isSubtree: boolean) => Array<object>;
};

const animation: { animator: Animator | null } = { animator: null };

export function setAnimator(animator: Animator): void {
  animation.animator = animator;
}

function animator(): Animator {
  if (animation.animator == null)
    throw new DOMException(
      "Animations need the DOM to be installed.",
      "NotSupportedError",
    );
  return animation.animator;
}

export class SNElement extends SNContainer {
  private styleDeclaration: CSSStyleDeclaration | null = null;
  private readonly contextMenuListeners = [
    new Set<object>(),
    new Set<object>(),
  ] as const;
  private tokenList: DOMTokenList | null = null;
  private datasetProxy: Record<string, string | undefined> | null = null;
  private templateContent: SNFragment | null = null;
  private validityObject: ValidityState | null = null;
  private fileList: FileList | null = null;
  readonly kind = "element";
  readonly tag: string;
  readonly namespaceURI: string;
  readonly attributes = new AttributeMap(this);
  scrollPosition = { x: 0, y: 0 };
  naturalWidth = 0;
  naturalHeight = 0;
  complete = true;
  currentSrc = "";
  focusState = 0;
  validityState = 0;
  customValidity = "";
  isValueDirty = false;
  isUserEdited = false;
  hasUserValidity = false;
  valueDefault: string | null = null;

  constructor(nodeId: number, tag: string) {
    super(nodeId);
    this.tag = tag;
    this.namespaceURI = SVG_TAGS.has(tag) ? SVG_NAMESPACE : HTML_NAMESPACE;
    if (tag === "template")
      Object.defineProperty(this, "content", {
        get: () => this.templateFragment(),
        enumerable: true,
      });
  }

  private selection(action: string): {
    start: number;
    end: number;
    direction: string;
  } {
    if (!this.isSelectable)
      throw new DOMException(
        `Failed to ${action} 'HTMLInputElement': The input element's type ('${this.type}') does not support selection.`,
        "InvalidStateError",
      );
    return { ...controlSelection(this) };
  }

  private setFiles(list: FileList | null): void {
    const label = fileLabel(this.fileList);
    this.fileList = list;
    markValidity();
    const next = fileLabel(list);
    if (next !== label)
      bridge.emit(OP.setLabel, this.nodeId, bridge.string(next));
  }

  private trackContextMenu(
    listener: object,
    options: boolean | { capture?: boolean } | undefined,
    isAdded: boolean,
  ): void {
    const isCapture =
      typeof options === "boolean" ? options : options?.capture === true;
    const listeners = this.contextMenuListeners[isCapture ? 1 : 0];
    const before = this.listenerState;
    if (isAdded) listeners.add(listener);
    else listeners.delete(listener);
    if (before !== this.listenerState) emitState(this);
  }

  override addEventListener(
    ...[type, listener, options]: Parameters<EventTarget["addEventListener"]>
  ): void {
    super.addEventListener(type, listener, options);
    if (type === "contextmenu" && listener != null)
      this.trackContextMenu(listener, options, true);
  }

  override removeEventListener(
    ...[type, listener, options]: Parameters<EventTarget["removeEventListener"]>
  ): void {
    super.removeEventListener(type, listener, options);
    if (type === "contextmenu" && listener != null)
      this.trackContextMenu(listener, options, false);
  }

  get listenerState(): number {
    const [bubbling, capturing] = this.contextMenuListeners;
    return bubbling.size + capturing.size > 0 ? CONTEXT_MENU_STATE : 0;
  }

  override get nodeName(): string {
    return this.tagName;
  }

  get tagName(): string {
    return this.namespaceURI === HTML_NAMESPACE
      ? this.tag.toUpperCase()
      : this.tag;
  }

  get localName(): string {
    return this.tag;
  }

  get id(): string {
    return this.attributes.get("id") ?? "";
  }

  set id(value: string) {
    writeAttribute(this, "id", value);
  }

  get className(): string {
    return this.attributes.get("class") ?? "";
  }

  set className(value: string) {
    writeAttribute(this, "class", value);
  }

  get classList(): DOMTokenList {
    this.tokenList ??= new DOMTokenList(this, "class");
    return this.tokenList;
  }

  get style(): CSSStyleDeclaration {
    this.styleDeclaration ??= inlineStyle(this);
    return this.styleDeclaration;
  }

  set style(value: string) {
    writeAttribute(this, "style", value);
  }

  get dataset(): Record<string, string | undefined> {
    this.datasetProxy ??= dataset(this);
    return this.datasetProxy;
  }

  get children(): Array<SNElement> {
    return [...this.childNodes].filter(
      (child): child is SNElement => child instanceof SNElement,
    );
  }

  get nextElementSibling(): SNElement | null {
    let current = this.next;
    while (current != null && !(current instanceof SNElement))
      current = current.next;
    return current;
  }

  get previousElementSibling(): SNElement | null {
    let current = this.prev;
    while (current != null && !(current instanceof SNElement))
      current = current.prev;
    return current;
  }

  get innerText(): string {
    return renderedText(this);
  }

  set innerText(value: string) {
    this.textContent = value;
  }

  templateFragment(): SNFragment | undefined {
    if (this.tag !== "template") return undefined;
    this.templateContent ??= createFragment();
    return this.templateContent;
  }

  get innerHTML(): string {
    return childrenHTML(this.templateFragment() ?? this);
  }

  set innerHTML(value: string) {
    replaceAll(this.templateFragment() ?? this, [parseHTML(this, value)]);
  }

  getHTML(): string {
    return childrenHTML(this.templateFragment() ?? this);
  }

  get outerHTML(): string {
    return serialize(this);
  }

  set outerHTML(value: string) {
    const { parent } = this;
    if (parent == null)
      throw new DOMException(
        "This element has no parent.",
        "NoModificationAllowedError",
      );
    replaceNode(
      parent,
      [parseHTML(parent instanceof SNElement ? parent : null, value)],
      this,
    );
  }

  insertAdjacentHTML(position: string, value: string): void {
    const where = position.toLowerCase();
    if (where === "afterbegin" || where === "beforeend") {
      insertNode(
        this,
        parseHTML(this, value),
        where === "afterbegin" ? this.first : null,
      );
      return;
    }
    if (where !== "beforebegin" && where !== "afterend")
      throw new DOMException(
        `"${position}" is not a valid position.`,
        "SyntaxError",
      );
    const { parent } = this;
    if (parent == null)
      throw new DOMException(
        "This element has no parent.",
        "NoModificationAllowedError",
      );
    insertNode(
      parent,
      parseHTML(parent instanceof SNElement ? parent : null, value),
      where === "beforebegin" ? this : this.next,
    );
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(attributeName(this, name)) ?? null;
  }

  setAttribute(name: string, value: unknown): void {
    writeAttribute(this, attributeName(this, name), String(value));
  }

  removeAttribute(name: string): void {
    writeAttribute(this, attributeName(this, name), null);
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(attributeName(this, name));
  }

  hasAttributes(): boolean {
    return this.attributes.size > 0;
  }

  getAttributeNames(): Array<string> {
    return [...this.attributes.keys()];
  }

  toggleAttribute(name: string, isForced?: boolean): boolean {
    const isHas = this.hasAttribute(name);
    if (isHas && isForced !== true) {
      this.removeAttribute(name);
      return false;
    }
    if (!isHas && isForced !== false) this.setAttribute(name, "");
    return true;
  }

  matches(selector: string): boolean {
    return doesMatch(this, selector, "matches");
  }

  closest(selector: string): SNElement | null {
    doesMatch(this, selector, "closest");
    return closest(this, (element) => doesMatch(element, selector, "closest"));
  }

  get src(): string {
    const src = this.attributes.get("src") ?? "";
    return src === "" ? "" : resolveURL(src);
  }

  set src(next: string) {
    writeAttribute(this, "src", next);
  }

  get href(): string {
    return urlPart(this)?.href ?? this.attributes.get("href") ?? "";
  }

  set href(value: string) {
    writeAttribute(this, "href", value);
  }

  get origin(): string {
    return urlPart(this)?.origin ?? "";
  }

  get protocol(): string {
    return urlPart(this)?.protocol ?? ":";
  }

  get host(): string {
    return urlPart(this)?.host ?? "";
  }

  get hostname(): string {
    return urlPart(this)?.hostname ?? "";
  }

  get port(): string {
    return urlPart(this)?.port ?? "";
  }

  get pathname(): string {
    return urlPart(this)?.pathname ?? "";
  }

  get search(): string {
    return urlPart(this)?.search ?? "";
  }

  get hash(): string {
    return urlPart(this)?.hash ?? "";
  }

  get action(): string {
    const action = this.attributes.get("action");
    return action == null || action === ""
      ? roots().document.URL
      : resolveURL(action);
  }

  set action(value: string) {
    writeAttribute(this, "action", value);
  }

  get method(): string {
    return formMethod(this.attributes.get("method") ?? "get");
  }

  set method(value: string) {
    writeAttribute(this, "method", value);
  }

  get enctype(): string {
    return formEnctype(this.attributes.get("enctype") ?? "");
  }

  get formAction(): string {
    const action = this.attributes.get("formaction");
    return action == null || action === ""
      ? roots().document.URL
      : resolveURL(action);
  }

  set formAction(value: string) {
    writeAttribute(this, "formaction", value);
  }

  get formMethod(): string {
    const method = this.attributes.get("formmethod");
    return method == null ? "" : formMethod(method);
  }

  get formEnctype(): string {
    const type = this.attributes.get("formenctype");
    return type == null ? "" : formEnctype(type);
  }

  get elements(): Array<SNElement> {
    return formControls(this);
  }

  get length(): number {
    return formControls(this).length;
  }

  submit(): void {
    formSubmitted(this, null);
  }

  requestSubmit(submitter: SNElement | null = null): void {
    if (submitter != null && submitter.form !== this)
      throw new DOMException(
        "Failed to execute 'requestSubmit' on 'HTMLFormElement': The specified element is not owned by this form element.",
        "NotFoundError",
      );
    submit(this, submitter);
  }

  reset(): void {
    reset(this);
  }

  checkValidity(): boolean {
    return this.tag === "form"
      ? invalidControls(this).length === 0
      : checkControl(this) === "valid";
  }

  reportValidity(): boolean {
    if (this.tag === "form") return isValidAfterReport(this);
    const result = checkControl(this);
    if (result === "unhandled") reveal(this);
    return result === "valid";
  }

  setCustomValidity(message: unknown): void {
    this.customValidity = String(message);
    markValidity();
  }

  get validity(): ValidityState {
    this.validityObject ??= new ValidityState(() => validityOf(this));
    return this.validityObject;
  }

  get validationMessage(): string {
    return willValidate(this) ? validityOf(this).message : "";
  }

  get willValidate(): boolean {
    return willValidate(this);
  }

  collectFormEntries(
    submitter: SNElement | null,
  ): Array<[string, string | File]> {
    return formEntries(this, submitter);
  }

  get htmlFor(): string {
    return this.attributes.get("for") ?? "";
  }

  set htmlFor(value: string) {
    writeAttribute(this, "for", value);
  }

  get control(): SNElement | null {
    return this.tag === "label" ? labeledControl(this) : null;
  }

  get labels(): Array<SNElement> {
    return [...descendants(roots().html)].filter(
      (element) => element.tag === "label" && labeledControl(element) === this,
    );
  }

  get type(): string {
    const fallback =
      this.tag === "input" ? "text" : this.tag === "button" ? "submit" : "";
    return (this.attributes.get("type") ?? fallback).toLowerCase();
  }

  set type(value: string) {
    writeAttribute(this, "type", value);
  }

  get value(): string {
    if (this.tag === "select") {
      const selected = this.selectedOptions[0];
      return selected?.value ?? "";
    }
    if (this.tag === "option" && !this.attributes.has("value"))
      return textOf(this).trim();
    const value = this.attributes.get("value");
    if (this.tag !== "input") return value ?? "";
    if (this.type === "file") {
      const first = this.fileList?.[0];
      return first == null ? "" : `C:\\fakepath\\${first.name}`;
    }
    if (value == null && (this.type === "checkbox" || this.type === "radio"))
      return "on";
    return sanitizeValue(this.type, value ?? "", this.attributes);
  }

  set value(next: string) {
    if (this.tag === "select") {
      for (const option of this.options)
        option.selected = option.value === next;
      return;
    }
    if (this.tag === "input" && this.type === "file") {
      if (next !== "")
        throw new DOMException(
          "Failed to set the 'value' property on 'HTMLInputElement': This input element accepts a filename, which may only be programmatically set to the empty string.",
          "InvalidStateError",
        );
      this.setFiles(null);
      return;
    }
    const previous = this.value;
    this.isValueDirty = true;
    this.isUserEdited = false;
    writeAttribute(
      this,
      "value",
      next,
      this.tag !== "input" && this.tag !== "textarea",
    );
    if (this.isSelectable && this.value !== previous) moveCaretToEnd(this);
  }

  get defaultValue(): string {
    return this.value;
  }

  get valueAsNumber(): number {
    return this.tag === "input" ? valueAsNumber(this.type, this.value) : NaN;
  }

  get valueAsDate(): Date | null {
    if (
      this.tag !== "input" ||
      !["date", "month", "week", "time"].includes(this.type)
    )
      return null;
    const time = this.valueAsNumber;
    if (Number.isNaN(time)) return null;
    if (this.type !== "month") return new Date(time);
    const date = new Date(0);
    date.setUTCFullYear(
      1970 + Math.floor(time / 12),
      ((time % 12) + 12) % 12,
      1,
    );
    return date;
  }

  get options(): Array<SNElement> {
    return [...descendants(this)].filter((element) => element.tag === "option");
  }

  get selectedOptions(): Array<SNElement> {
    const { options } = this;
    const selected = options.filter((option) => option.selected);
    if (selected.length > 0 || this.attributes.has("multiple")) return selected;
    const fallback = options.find((option) => !option.disabled);
    return fallback == null ? [] : [fallback];
  }

  get selectedIndex(): number {
    const [selected] = this.selectedOptions;
    return selected == null ? -1 : this.options.indexOf(selected);
  }

  set selectedIndex(index: number) {
    for (const [position, option] of this.options.entries())
      option.selected = position === index;
  }

  get selected(): boolean {
    return this.attributes.has("selected");
  }

  set selected(next: boolean) {
    writeAttribute(this, "selected", next ? "" : null, false);
  }

  get checked(): boolean {
    return this.attributes.has("checked");
  }

  set checked(next: boolean) {
    writeAttribute(this, "checked", next ? "" : null, false);
  }

  get defaultChecked(): boolean {
    return this.checked;
  }

  get disabled(): boolean {
    return FORM_CONTROLS.has(this.tag) && this.attributes.has("disabled");
  }

  set disabled(next: boolean) {
    writeAttribute(this, "disabled", next ? "" : null);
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

  get files(): FileList | null {
    if (this.tag !== "input" || this.type !== "file") return null;
    this.fileList ??= new FileList();
    return this.fileList;
  }

  set files(list: FileList | null) {
    if (
      this.tag !== "input" ||
      this.type !== "file" ||
      !(list instanceof FileList)
    )
      return;
    this.setFiles(list);
  }

  get isSelectable(): boolean {
    return (
      this.tag === "textarea" ||
      (this.tag === "input" && SELECTABLE.has(this.type))
    );
  }

  get isFocused(): boolean {
    return focus.element === this;
  }

  get selectionStart(): number | null {
    return this.isSelectable ? controlSelection(this).start : null;
  }

  set selectionStart(value: number | null) {
    const { end, direction } = this.selection(
      "set the 'selectionStart' property on",
    );
    const start = Number(value) >>> 0;
    this.setSelectionRange(start, Math.max(start, end), direction);
  }

  get selectionEnd(): number | null {
    return this.isSelectable ? controlSelection(this).end : null;
  }

  set selectionEnd(value: number | null) {
    const { start, direction } = this.selection(
      "set the 'selectionEnd' property on",
    );
    this.setSelectionRange(start, Number(value) >>> 0, direction);
  }

  get selectionDirection(): string | null {
    return this.isSelectable ? controlSelection(this).direction : null;
  }

  set selectionDirection(value: string | null) {
    const { start, end } = this.selection(
      "set the 'selectionDirection' property on",
    );
    this.setSelectionRange(start, end, String(value));
  }

  setSelectionRange(start: number, end: number, direction = "none"): void {
    this.selection("execute 'setSelectionRange' on");
    selectControl(this, start >>> 0, end >>> 0, direction);
  }

  setRangeText(
    replacement: string,
    from?: number,
    to?: number,
    mode = "preserve",
  ): void {
    const current = this.selection("execute 'setRangeText' on");
    const start = from == null ? current.start : from >>> 0;
    const end = to == null ? current.end : to >>> 0;
    if (start > end)
      throw new DOMException(
        `Failed to execute 'setRangeText' on '${this.tag === "textarea" ? "HTMLTextAreaElement" : "HTMLInputElement"}': The provided start value (${start}) is larger than the provided end value (${end}).`,
        "IndexSizeError",
      );
    const value = this.value;
    const head = Math.min(start, value.length);
    const tail = Math.min(end, value.length);
    const text = replacement;
    this.value = value.slice(0, head) + text + value.slice(tail);
    const delta = text.length - (tail - head);
    const newEnd = head + text.length;
    let [selectStart, selectEnd] = [current.start, current.end];
    switch (mode) {
      case "select": {
        [selectStart, selectEnd] = [head, newEnd];
        break;
      }
      case "start": {
        [selectStart, selectEnd] = [head, head];
        break;
      }
      case "end": {
        [selectStart, selectEnd] = [newEnd, newEnd];
        break;
      }
      default: {
        if (selectStart > tail) selectStart += delta;
        else if (selectStart > head) selectStart = head;
        if (selectEnd > tail) selectEnd += delta;
        else if (selectEnd > head) selectEnd = newEnd;
      }
    }
    selectControl(this, selectStart, selectEnd, current.direction, {
      isForced: true,
    });
  }

  select(): void {
    const wasFocused = this.isFocused;
    this.focus();
    if (!this.isSelectable) return;
    const { start, end } = controlSelection(this);
    if (!wasFocused && start === 0 && end === this.value.length)
      queueSelectionChange(this);
    selectControl(this, 0, this.value.length, "none");
  }

  get tabIndex(): number {
    const raw = this.attributes.get("tabindex")?.trim() ?? "";
    const value = raw === "" ? NaN : Number(raw);
    if (Number.isSafeInteger(value)) return value;
    return isFocusable(this) ? 0 : -1;
  }

  set tabIndex(value: number) {
    writeAttribute(this, "tabindex", String(value));
  }

  get currentCSSZoom(): number {
    return 1;
  }

  getBoundingClientRect(): DOMRectLike {
    bridge.flush();
    const [x = 0, y = 0, width = 0, height = 0] =
      nativeHost()?.rect?.(this.nodeId) ?? [];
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

  getClientRects(): Array<DOMRectLike> {
    const rect = this.getBoundingClientRect();
    return rect.width === 0 && rect.height === 0 && !this.isConnected
      ? []
      : [rect];
  }

  get offsetWidth(): number {
    return Math.round(this.getBoundingClientRect().width);
  }

  get offsetHeight(): number {
    return Math.round(this.getBoundingClientRect().height);
  }

  get offsetLeft(): number {
    return Math.round(this.getBoundingClientRect().left);
  }

  get offsetTop(): number {
    return Math.round(
      this.getBoundingClientRect().top + roots().html.scrollPosition.y,
    );
  }

  get offsetParent(): SNElement | null {
    return this.isConnected && this !== roots().body ? roots().body : null;
  }

  get clientWidth(): number {
    if (this === roots().html) return nativeHost()?.viewport?.()[0] ?? 0;
    return this.offsetWidth - borderOf(this, "left") - borderOf(this, "right");
  }

  get clientHeight(): number {
    if (this === roots().html) return nativeHost()?.viewport?.()[1] ?? 0;
    return this.offsetHeight - borderOf(this, "top") - borderOf(this, "bottom");
  }

  get scrollWidth(): number {
    return Math.max(this.clientWidth, Math.round(contentSize(this)[0]));
  }

  get scrollHeight(): number {
    return Math.max(this.clientHeight, Math.round(contentSize(this)[1]));
  }

  get scrollTop(): number {
    return scrollerOf(this).scrollPosition.y;
  }

  set scrollTop(y: number) {
    const scroller = scrollerOf(this);
    scrollWith(
      scroller,
      { x: scroller.scrollPosition.x, y },
      { kind: "end", x: false, y: true },
    );
  }

  get scrollLeft(): number {
    return scrollerOf(this).scrollPosition.x;
  }

  set scrollLeft(x: number) {
    const scroller = scrollerOf(this);
    scrollWith(
      scroller,
      { x, y: scroller.scrollPosition.y },
      { kind: "end", x: true, y: false },
    );
  }

  scrollTo(
    x: number | { left?: number; top?: number; behavior?: string } = {},
    y = 0,
  ): void {
    const scroller = scrollerOf(this);
    if (typeof x === "number") {
      scrollWith(scroller, { x, y }, { kind: "end", x: true, y: true });
      return;
    }
    scrollWith(
      scroller,
      {
        x: x.left ?? scroller.scrollPosition.x,
        y: x.top ?? scroller.scrollPosition.y,
      },
      { kind: "end", x: x.left != null, y: x.top != null },
    );
  }

  scroll(
    x: number | { left?: number; top?: number; behavior?: string } = {},
    y = 0,
  ): void {
    this.scrollTo(x, y);
  }

  scrollBy(x: number | { left?: number; top?: number } = {}, y = 0): void {
    const delta = typeof x === "number" ? { left: x, top: y } : x;
    const scroller = scrollerOf(this);
    const dx = delta.left ?? 0;
    const dy = delta.top ?? 0;
    const { x: left, y: top } = scroller.scrollPosition;
    scrollWith(
      scroller,
      { x: left + dx, y: top + dy },
      { kind: "displacement", dx, dy },
    );
  }

  scrollIntoView(
    options:
      | boolean
      | {
          block?: ScrollAlignment;
          inline?: ScrollAlignment;
          behavior?: string;
        } = true,
  ): void {
    const { block = "start", inline = "nearest" } =
      typeof options === "boolean"
        ? { block: options ? "start" : "end" }
        : options;
    const margin = SIDES.map((side) =>
      lengthOf(computedOf(this, `scroll-margin-${side}`), 0),
    );
    for (const [scroller, port] of scrollports(this)) {
      const box = this.getBoundingClientRect();
      const target = rectFrom(
        box.left - (margin[3] ?? 0),
        box.top - (margin[0] ?? 0),
        box.right + (margin[1] ?? 0),
        box.bottom + (margin[2] ?? 0),
      );
      const padding = SIDES.map((side, index) =>
        lengthOf(
          computedOf(scroller, `scroll-padding-${side}`),
          index % 2 === 0 ? port.height : port.width,
        ),
      );
      const dx = alignment(
        target.left,
        target.right,
        port.left + (padding[3] ?? 0),
        port.right - (padding[1] ?? 0),
        inline,
      );
      const dy = alignment(
        target.top,
        target.bottom,
        port.top + (padding[0] ?? 0),
        port.bottom - (padding[2] ?? 0),
        block,
      );
      if (dx !== 0 || dy !== 0)
        scroller.scrollTo(scroller.scrollLeft + dx, scroller.scrollTop + dy);
    }
  }

  focus(): void {
    focusElement(this, false);
  }

  blur(): void {
    if (focus.element === this) focusElement(null, false);
  }

  click(): void {
    if (this.disabled) return;
    click(this, false);
  }

  animate(keyframes: unknown, options?: unknown): object {
    return animator().animate(this, keyframes, options);
  }

  getAnimations(options?: { subtree?: boolean }): Array<object> {
    return animator().list(this, options?.subtree === true);
  }

  attachShadow(): never {
    throw new DOMException(
      "Shadow roots are not supported.",
      "NotSupportedError",
    );
  }
}

reflect(SNElement.prototype, {
  title: "string",
  lang: "string",
  dir: "string",
  name: "string",
  alt: "string",
  placeholder: "string",
  target: "string",
  formTarget: "string",
  rel: "string",
  download: "string",
  role: "string",
  autocomplete: "string",
  inputMode: "string",
  min: "string",
  max: "string",
  step: "string",
  pattern: "string",
  accept: "string",
  capture: "string",
  hidden: "boolean",
  inert: "boolean",
  readOnly: "boolean",
  required: "boolean",
  multiple: "boolean",
  autofocus: "boolean",
  noValidate: "boolean",
  formNoValidate: "boolean",
  maxLength: "length",
  minLength: "length",
  open: "boolean",
});

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function attributeName(element: SNElement, name: string): string {
  return element.namespaceURI === HTML_NAMESPACE ? name.toLowerCase() : name;
}

function childrenHTML(node: SNParent): string {
  return [...node.nodes()].map((child) => serialize(child)).join("");
}

function escapeText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function openTag(element: SNElement): string {
  const attributes = [...element.attributes.entries()]
    .map(
      ([name, value]) =>
        ` ${name}="${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`,
    )
    .join("");
  return `<${element.tag}${attributes}>`;
}

function serialize(node: SNChild): string {
  if (node instanceof SNText) return escapeText(node.data);
  if (node instanceof SNComment) return `<!--${node.data}-->`;
  const open = openTag(node);
  if (VOID_TAGS.has(node.tag)) return open;
  return `${open}${childrenHTML(node.templateFragment() ?? node)}</${node.tag}>`;
}

export class SNFragment extends SNContainer {
  readonly kind = "fragment";
}

export class SNText extends SNNode {
  private value: string;
  readonly kind = "text";

  constructor(nodeId: number, data: string) {
    super(nodeId);
    this.value = data;
  }

  get data(): string {
    return this.value;
  }

  set data(text: string) {
    const next = text;
    queueCharacterData(this, this.value);
    if (next === this.value) return;
    this.value = next;
    rangesChanged(this, next.length);
    bridge.emit(OP.setText, this.nodeId, bridge.string(next));
    if (this.parent instanceof SNElement && this.parent.tag === "option")
      markValidity();
    sheetTextChanged(this.parent);
  }

  get length(): number {
    return this.value.length;
  }

  get wholeText(): string {
    return this.value;
  }
}

export class SNComment extends SNNode {
  private value: string;
  readonly kind = "comment";

  constructor(nodeId: number, data: string) {
    super(nodeId);
    this.value = data;
  }

  get data(): string {
    return this.value;
  }

  set data(text: string) {
    queueCharacterData(this, this.value);
    this.value = text;
    rangesChanged(this, text.length);
  }

  get length(): number {
    return this.data.length;
  }
}

export const html = bridge.register(new SNElement(0, "html"));
export const body = bridge.register(new SNElement(BODY_ID, "body"));
export const head = bridge.register(new SNElement(bridge.id(), "head"));
html.first = head;
html.last = body;
head.parent = html;
head.next = body;
body.parent = html;
body.prev = head;

export const selection = new Selection(() => {
  const element = focus.element;
  return element?.isSelectable === true ? element : null;
});

function treeNode(node: object): TreeNode {
  return node as TreeNode;
}

function snNode(node: object): SNNode {
  return node as SNNode;
}

function nodeAt(id: number, parentId: number | null): SNNode | null {
  const element = id === html.nodeId ? html : bridge.element(id);
  if (element != null) return element;
  const parent =
    parentId === html.nodeId ? html : bridge.element(parentId ?? -1);
  if (parent == null) return null;
  for (const child of parent.nodes()) if (child.nodeId === id) return child;
  return null;
}

function textQuery<Result>(request: Record<string, unknown>): Result | null {
  bridge.flush();
  const result = nativeHost()?.text?.(JSON.stringify(request));
  return result == null ? null : (JSON.parse(result) as Result | null);
}

export function caretPoint(x: number, y: number): [TreeNode, number] | null {
  const found = textQuery<[number, number, number | null, number]>({
    op: "caret",
    x,
    y,
  });
  if (found == null) return null;
  const [id, offset, parentId, placement] = found;
  const node = nodeAt(id, parentId);
  if (node == null) return null;
  if (placement === 0 || !(node instanceof SNElement))
    return [treeNode(node), offset];
  if (placement === 2) return [treeNode(node), [...node.nodes()].length];
  const parent = node.parent;
  return parent == null
    ? null
    : [treeNode(parent), [...parent.nodes()].indexOf(node)];
}

export function letterPoint(x: number, y: number): [SNText, number] | null {
  const found = textQuery<[number, number, number | null]>({
    op: "letter",
    x,
    y,
  });
  if (found == null) return null;
  const node = nodeAt(found[0], found[2]);
  return node instanceof SNText ? [node, found[1]] : null;
}

export function wordBounds(text: string): Array<number> {
  return textQuery<Array<number>>({ op: "words", text }) ?? [];
}

export function highlightRects(
  parts: Array<Array<number>>,
): Array<Array<number>> {
  return (
    textQuery<Array<Array<number>>>({ op: "rects", parts, clip: true }) ?? []
  );
}

export function highlightColor(element: SNElement): string | null {
  const colors = textQuery<Array<string>>({
    op: "highlight",
    node: element.nodeId,
  });
  const background = colors?.[1];
  return background == null || background === "rgba(0, 0, 0, 0)"
    ? null
    : background;
}

export const textHooks: {
  tap: (x: number, y: number) => void;
  command: (command: string) => boolean;
} = { tap: () => {}, command: () => false };

onRangeGeometry(
  (parts) => textQuery<Array<Array<number>>>({ op: "rects", parts }) ?? [],
);

onControlSelection((control, { start, end, direction }) => {
  callHost("selection.set", control.nodeId, { start, end, direction });
});

function fileLabel(list: FileList | null): string {
  if (list == null || list.length === 0) return "";
  return list.length === 1 ? (list[0]?.name ?? "") : `${list.length} files`;
}

function pickFiles(input: SNElement): void {
  if (!userActivation.isActive) {
    console.warn(
      "File chooser dialog can only be shown with a user activation.",
    );
    return;
  }
  callHost("file.pick", input.nodeId, {
    accept: input.attributes.get("accept") ?? "",
    multiple: input.attributes.has("multiple"),
    capture: input.attributes.get("capture") ?? null,
  });
}

type PickedFile = {
  name: string;
  type: string;
  size: number;
  lastModified: number;
};

onHostEvent("file.picked", (id, { files }, data) => {
  const input = bridge.element(id);
  if (input == null) return;
  if (!Array.isArray(files)) {
    fire(input, "cancel", { bubbles: true });
    return;
  }
  const bytes = new Uint8Array(data ?? new ArrayBuffer(0));
  let offset = 0;
  const picked: Array<File> = [];
  for (const file of files as Array<PickedFile>) {
    picked.push(
      new File([bytes.subarray(offset, offset + file.size)], file.name, {
        type: file.type,
        lastModified: file.lastModified,
      }),
    );
    offset += file.size;
  }
  input.files = new FileList(picked);
  fire(input, "input", { bubbles: true, composed: true });
  fire(input, "change", { bubbles: true });
});

onHostEvent("selection", (id, detail) => {
  const element = bridge.element(id);
  if (element?.isSelectable !== true) return;
  const anchor = Number(detail.anchor);
  const focus = Number(detail.focus);
  const start = Math.min(anchor, focus);
  const end = Math.max(anchor, focus);
  selectControl(element, start, end, directionOf(anchor, focus), {
    isSelectFired: start !== end,
    isPushed: false,
  });
});

export class SNDocument extends EventTarget {
  static readonly DOCUMENT_NODE = DOCUMENT_NODE;
  private titleText = "";
  declare readonly fonts: FontFaceSet;
  readonly nodeType = DOCUMENT_NODE;
  readonly nodeName = "#document";
  readonly parentNode = null;
  readonly parentElement = null;
  readonly readyState = "complete";
  readonly compatMode = "CSS1Compat";
  readonly contentType = "text/html";
  visibilityState: "visible" | "hidden" = "visible";

  get documentElement(): SNElement {
    return html;
  }

  get scrollingElement(): SNElement {
    return html;
  }

  getAnimations(): Array<object> {
    return animator().list(null, true);
  }

  get head(): SNElement {
    return head;
  }

  get body(): SNElement {
    return body;
  }

  get firstChild(): SNElement {
    return html;
  }

  get childNodes(): Array<SNElement> {
    return [html];
  }

  get children(): Array<SNElement> {
    return [html];
  }

  get defaultView(): typeof globalThis {
    return globalThis;
  }

  get ownerDocument(): null {
    return null;
  }

  get isConnected(): boolean {
    return true;
  }

  get location(): unknown {
    return Reflect.get(globalThis, "location");
  }

  get URL(): string {
    const location: unknown = Reflect.get(globalThis, "location");
    return location == null ? baseURL() : String(location);
  }

  get documentURI(): string {
    return this.URL;
  }

  get baseURI(): string {
    for (const node of head.nodes()) {
      const base =
        node instanceof SNElement && node.tag === "base"
          ? node.getAttribute("href")
          : null;
      if (base != null) return new URL(base, this.URL).href;
    }
    return this.URL;
  }

  get referrer(): string {
    return "";
  }

  get hidden(): boolean {
    return this.visibilityState === "hidden";
  }

  get activeElement(): SNElement {
    return activeElement();
  }

  get title(): string {
    const element = titleElement();
    return (element == null ? this.titleText : textOf(element))
      .replaceAll(/\s+/g, " ")
      .trim();
  }

  set title(value: string) {
    this.titleText = value;
    const element = titleElement();
    if (element != null) element.textContent = this.titleText;
    scheduleFlush();
  }

  get cookie(): string {
    return nativeHost()?.cookie?.(this.URL) ?? "";
  }

  set cookie(value: string) {
    nativeHost()?.setCookie?.(this.URL, value);
  }

  hasFocus(): boolean {
    return this.visibilityState === "visible";
  }

  contains(node: SNNode | null): boolean {
    return node?.isConnected === true;
  }

  getRootNode(): SNDocument {
    return this;
  }

  createElement(name: string): SNElement {
    return createElement(name.toLowerCase());
  }

  createElementNS(_namespace: string | null, name: string): SNElement {
    return createElement(name);
  }

  createTextNode(data: string): SNText {
    return createText(data);
  }

  createComment(data: string): SNComment {
    return createComment(data);
  }

  createRange(): Range {
    return new Range();
  }

  createDocumentFragment(): SNFragment {
    return createFragment();
  }

  adoptNode<T extends SNNode>(node: T): T {
    if (node.parent != null) removeNode(asChild(node));
    return node;
  }

  importNode(): never {
    throw new DOMException("importNode is not supported.", "NotSupportedError");
  }

  getElementById(id: string): SNElement | null {
    return byId(id);
  }

  querySelector(selector: string): SNElement | null {
    return documentQuery(selector, "querySelector")[0] ?? null;
  }

  querySelectorAll(selector: string): Array<SNElement> {
    return documentQuery(selector, "querySelectorAll");
  }

  getElementsByTagName(name: string): Array<SNElement> {
    const tag = name.toLowerCase();
    return tag === "html" || tag === "*"
      ? [html, ...elementsByTag(html, tag)]
      : elementsByTag(html, tag);
  }

  getElementsByClassName(names: string): Array<SNElement> {
    return elementsByClass(html, names);
  }

  getElementsByName(name: string): Array<SNElement> {
    return [...descendants(html)].filter(
      (element) => element.attributes.get("name") === name,
    );
  }

  elementFromPoint(x: number, y: number): SNElement | null {
    bridge.flush();
    const id = nativeHost()?.hitTest?.(x, y);
    return id == null ? null : (bridge.element(id) ?? null);
  }

  execCommand(command: string): boolean {
    return textHooks.command(command.toLowerCase());
  }

  getSelection(): Selection {
    return selection;
  }

  caretPositionFromPoint(x: number, y: number): CaretPosition | null {
    const point = caretPoint(x, y);
    return point == null ? null : new CaretPosition(point[0], point[1]);
  }

  caretRangeFromPoint(x: number, y: number): Range | null {
    const point = caretPoint(x, y);
    if (point == null) return null;
    const range = new Range();
    range.setStart(point[0], point[1]);
    return range;
  }

  createEvent(): never {
    throw new DOMException(
      "createEvent is not supported; construct the event instead.",
      "NotSupportedError",
    );
  }

  override eventParent(event: Event): EventTarget | null {
    return event.type === "load" ? null : windowTarget;
  }
}

function baseURL(): string {
  return nativeHost()?.url ?? nativeHost()?.baseURL ?? "about:blank";
}

const attributeWatchers = new Map<
  string,
  (element: SNElement, name: string) => void
>();

export function watchAttributes(
  tag: string,
  listener: (element: SNElement, name: string) => void,
): void {
  attributeWatchers.set(tag, listener);
}

export function watchElements(tag: string): Set<SNElement> {
  const found = watched.get(tag) ?? new Set<SNElement>();
  watched.set(tag, found);
  return found;
}

function createElement(name: string): SNElement {
  const element = bridge.register(new SNElement(bridge.id(), name));
  watched.get(name)?.add(element);
  bridge.emit(OP.createElement, element.nodeId, bridge.string(name));
  if (VALIDATED_TAGS.has(name)) {
    validated.add(element);
    markValidity();
  }
  return element;
}

function createText(data: string): SNText {
  const text = new SNText(bridge.id(), data);
  bridge.emit(OP.createText, text.nodeId, bridge.string(data));
  return text;
}

function createComment(data: string): SNComment {
  const comment = new SNComment(bridge.id(), data);
  bridge.emit(OP.createComment, comment.nodeId);
  return comment;
}

export function parseHTML(
  context: SNElement | null,
  markup: string,
  fallback = "body",
): SNFragment {
  const namespace =
    context?.namespaceURI === SVG_NAMESPACE ? parse5.NS.SVG : parse5.NS.HTML;
  const parsed = parseFragment(
    defaultTreeAdapter.createElement(context?.tag ?? fallback, namespace, []),
    markup,
    {},
  );
  const fragment = createFragment();
  for (const node of parsed.childNodes) {
    const built = fromParsed(node);
    if (built != null) insertNode(fragment, built, null);
  }
  return fragment;
}

function fromParsed(node: DefaultTreeAdapterMap["childNode"]): SNChild | null {
  if (defaultTreeAdapter.isTextNode(node)) return createText(node.value);
  if (defaultTreeAdapter.isCommentNode(node)) return createComment(node.data);
  if (!defaultTreeAdapter.isElementNode(node)) return null;
  const element = createElement(node.tagName);
  watched.get("script")?.delete(element);
  for (const { name, value, prefix } of node.attrs)
    element.setAttribute(prefix == null ? name : `${prefix}:${name}`, value);
  const parent = element.templateFragment() ?? element;
  const children =
    "content" in node ? node.content.childNodes : node.childNodes;
  for (const child of children) {
    const built = fromParsed(child);
    if (built != null) insertNode(parent, built, null);
  }
  return element;
}

function createFragment(): SNFragment {
  const fragment = new SNFragment(bridge.id());
  bridge.emit(OP.createFragment, fragment.nodeId);
  return fragment;
}

function cloneOf(node: SNNode, isDeep: boolean): SNChild | SNFragment {
  if (node instanceof SNText) return createText(node.data);
  if (node instanceof SNComment) return createComment(node.data);
  if (node instanceof SNElement) {
    const copy = createElement(node.tag);
    for (const [name, value] of node.attributes.entries())
      writeAttribute(copy, name, value);
    if (!isDeep) return copy;
    copyChildren(node, copy);
    const content = node.templateFragment();
    if (content != null) copyChildren(content, copy.templateFragment() ?? copy);
    return copy;
  }
  const copy = createFragment();
  if (isDeep && node instanceof SNContainer) copyChildren(node, copy);
  return copy;
}

function copyChildren(from: SNContainer, to: SNElement | SNFragment): void {
  for (const child of from.nodes()) insertNode(to, cloneOf(child, true), null);
}

withEventHandlers(SNNode);
withEventHandlers(SNDocument);

export const document = new SNDocument();
attachRangeDocument(document);

function roots(): {
  html: SNElement;
  body: SNElement;
  head: SNElement;
  document: SNDocument;
} {
  return { html, body, head, document };
}

function scrollerOf(element: SNElement): SNElement {
  return element === body ? html : element;
}

function lengthOf(value: string, basis: number): number {
  const calc = /^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(value);
  if (calc != null)
    return (
      (Number(calc[1]) / 100) * basis +
      (calc[2] === "-" ? -1 : 1) * Number(calc[3])
    );
  const number = Number(value.replace(/(?:px|%)$/, ""));
  if (Number.isNaN(number)) return 0;
  return value.endsWith("%") ? (number / 100) * basis : number;
}

type Landing = {
  id: number;
  x?: number;
  y?: number;
  block: number | null;
  inline: number | null;
};

type SnapRequest =
  | { kind: "end"; x: boolean; y: boolean }
  | { kind: "displacement" | "page"; dx: number; dy: number };

const snapEvents = new WeakMap<
  SNElement,
  { changing: string | null; change: string | null }
>();

function askCore(request: Record<string, unknown>): unknown {
  const host = nativeHost();
  if (host?.animations == null) return null;
  bridge.flush();
  return JSON.parse(host.animations(JSON.stringify(request))) as unknown;
}

function fireSnap(
  scroller: SNElement,
  type: "scrollsnapchanging" | "scrollsnapchange",
  landing: Pick<Landing, "block" | "inline">,
): void {
  const target = (id: number | null): SNElement | null =>
    id == null ? null : (bridge.element(id) ?? null);
  const event = new SnapEvent(type, {
    snapTargetBlock: target(landing.block),
    snapTargetInline: target(landing.inline),
  });
  event.isTrusted = true;
  dispatch(scroller, event);
}

function snapChanging(
  scroller: SNElement,
  landing: Pick<Landing, "block" | "inline">,
): void {
  const state = snapEvents.get(scroller) ?? { changing: null, change: null };
  snapEvents.set(scroller, state);
  const key = `${landing.block} ${landing.inline}`;
  if (state.changing === key) return;
  state.changing = key;
  fireSnap(scroller, "scrollsnapchanging", landing);
}

function snapChange(
  scroller: SNElement,
  landing: Pick<Landing, "block" | "inline">,
): void {
  snapChanging(scroller, landing);
  const state = snapEvents.get(scroller);
  const key = `${landing.block} ${landing.inline}`;
  if (state == null || state.change === key) return;
  state.change = key;
  fireSnap(scroller, "scrollsnapchange", landing);
}

function scrollWith(
  scroller: SNElement,
  target: { x: number; y: number },
  request: SnapRequest,
): void {
  const from = request.kind === "end" ? target : scroller.scrollPosition;
  const landing = askCore({
    op: "snap",
    id: scroller.nodeId,
    left: from.x,
    top: from.y,
    ...request,
  }) as Landing | null;
  const end =
    landing?.x == null || landing.y == null
      ? target
      : { x: Math.round(landing.x), y: Math.round(landing.y) };
  const [width, height, originX, originY] = contentSize(scroller);
  const position = {
    x: Math.max(
      0 - originX,
      Math.min(end.x, width - scroller.clientWidth - originX),
    ),
    y: Math.max(
      0 - originY,
      Math.min(end.y, height - scroller.clientHeight - originY),
    ),
  };
  const isMoving =
    position.x !== scroller.scrollPosition.x ||
    position.y !== scroller.scrollPosition.y;
  if (!isMoving) return;
  if (landing != null) snapChanging(scroller, landing);
  scroller.scrollPosition = position;
  nativeHost()?.scrollTo?.(scroller.nodeId, position.x, position.y);
  if (landing != null) snapChange(scroller, landing);
}

function resnap(): void {
  const landings = askCore({ op: "resnap" });
  if (!Array.isArray(landings)) return;
  for (const landing of landings as Array<Landing>) {
    const scroller = landing.id === 0 ? html : bridge.element(landing.id);
    if (scroller == null) continue;
    const state = snapEvents.get(scroller) ?? {
      changing: `${landing.block} ${landing.inline}`,
      change: null,
    };
    snapEvents.set(scroller, state);
    const { x, y } = scroller.scrollPosition;
    if (landing.x != null && landing.y != null) {
      const left = Math.round(landing.x);
      const top = Math.round(landing.y);
      if (left !== x || top !== y) {
        scroller.scrollPosition = { x: left, y: top };
        nativeHost()?.scrollTo?.(scroller.nodeId, left, top);
      }
    }
    snapChange(scroller, landing);
  }
}

function followSnap(element: SNElement): void {
  if (!snapEvents.has(element)) return;
  const snapped = askCore({ op: "snapped", id: element.nodeId }) as
    | (Pick<Landing, "block" | "inline"> & { settled: boolean })
    | null;
  if (snapped == null) return;
  if (snapped.settled) snapChange(element, snapped);
  else snapChanging(element, snapped);
}

type ScrollAlignment = "start" | "center" | "end" | "nearest";

const SCROLLING = new Set(["auto", "scroll"]);

function rectFrom(
  left: number,
  top: number,
  right: number,
  bottom: number,
): DOMRectLike {
  return {
    x: left,
    y: top,
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

function scrollport(element: SNElement): DOMRectLike {
  const box = element.getBoundingClientRect();
  return rectFrom(
    box.left + borderOf(element, "left"),
    box.top + borderOf(element, "top"),
    box.right - borderOf(element, "right"),
    box.bottom - borderOf(element, "bottom"),
  );
}

export function scrollports(
  element: SNElement,
): Array<[SNElement, DOMRectLike]> {
  bridge.flush();
  const out: Array<[SNElement, DOMRectLike]> = [];
  let current = element.parent;
  while (current !== body && current !== html && current instanceof SNElement) {
    if (current.attributes.has("data-sveltenative-surface")) return out;
    if (
      SCROLLING.has(computedOf(current, "overflow-x")) ||
      SCROLLING.has(computedOf(current, "overflow-y"))
    )
      out.push([current, scrollport(current)]);
    current = current.parent;
  }
  const [width = 0, height = 0] = nativeHost()?.viewport?.() ?? [];
  out.push([html, rectFrom(0, 0, width, height)]);
  return out;
}

function alignment(
  start: number,
  end: number,
  portStart: number,
  portEnd: number,
  align: ScrollAlignment,
): number {
  const alignStart = start - portStart;
  const alignEnd = end - portEnd;
  switch (align) {
    case "start": {
      return alignStart;
    }
    case "end": {
      return alignEnd;
    }
    case "center": {
      return (alignStart + alignEnd) / 2;
    }
    case "nearest": {
      if (start < portStart && end > portEnd) return 0;
      const isLarger = end - start > portEnd - portStart;
      if (start < portStart) return isLarger ? alignEnd : alignStart;
      if (end > portEnd) return isLarger ? alignStart : alignEnd;
      return 0;
    }
  }
}

function contentSize(element: SNElement): [number, number, number, number] {
  bridge.flush();
  const [width = 0, height = 0, originX = 0, originY = 0] =
    nativeHost()?.scrollSize?.(element.nodeId) ?? [];
  return [width, height, originX, originY];
}

function borderOf(
  element: SNElement,
  side: "top" | "right" | "bottom" | "left",
): number {
  const width = Number(
    computedOf(element, `border-${side}-width`).replace("px", ""),
  );
  return Number.isNaN(width) ? 0 : width;
}

export function computedOf(element: SNElement, property: string): string {
  return nativeHost()?.computed?.(element.nodeId, property) ?? "";
}

const BLOCK_DISPLAYS = new Set([
  "block",
  "flex",
  "grid",
  "flow-root",
  "list-item",
  "table",
  "table-caption",
  "table-row",
]);

class TextBuilder {
  private breaks = 0;
  private space = false;
  private isLineStart = true;
  readonly isOriginal: boolean;
  text = "";

  constructor(isOriginal = false) {
    this.isOriginal = isOriginal;
  }

  private flush(): void {
    if (this.text !== "" && this.breaks > 0) {
      this.text += "\n".repeat(this.breaks);
      this.isLineStart = true;
    } else if (this.space && !this.isLineStart) this.text += " ";
    this.breaks = 0;
    this.space = false;
  }

  continueLine(): void {
    this.isLineStart = false;
  }

  lineBreaks(count: number): void {
    if (count === 0) return;
    this.breaks = Math.max(this.breaks, count);
    this.space = false;
  }

  preserved(text: string): void {
    this.flush();
    this.text += text;
    this.isLineStart = text.endsWith("\n");
  }

  collapsed(text: string): void {
    const words = text.replaceAll(/[\t\n\f\r ]+/g, " ").split(" ");
    for (const [index, word] of words.entries()) {
      if (index > 0) this.space = true;
      if (word === "") continue;
      this.flush();
      this.text += word;
      this.isLineStart = false;
    }
  }

  invisible(text: string): void {
    if (text.trim() === "") return;
    this.flush();
    this.isLineStart = false;
  }

  endLine(text: string): void {
    this.space = false;
    this.preserved(text);
  }
}

function transformed(data: string, transform: string): string {
  if (transform === "uppercase") return data.toUpperCase();
  if (transform === "lowercase") return data.toLowerCase();
  if (transform === "capitalize")
    return data.replaceAll(
      /(^|[^\p{L}\p{N}])(\p{L})/gu,
      (_, before: string, letter: string) => `${before}${letter.toUpperCase()}`,
    );
  return data;
}

function collectTextNode(
  raw: string,
  out: TextBuilder,
  parent: SNElement,
): void {
  const data = out.isOriginal
    ? raw
    : transformed(raw, computedOf(parent, "text-transform"));
  if (computedOf(parent, "visibility") !== "visible") {
    out.invisible(data);
    return;
  }
  const whitespace = computedOf(parent, "white-space");
  if (whitespace === "pre-line")
    for (const [index, line] of data.split("\n").entries()) {
      if (index > 0) out.endLine("\n");
      out.collapsed(line);
    }
  else if (whitespace === "break-spaces" || whitespace.startsWith("pre"))
    out.preserved(data);
  else out.collapsed(data);
}

function rangeSlice(node: SNText, range: Range): string | null {
  const parent = node.parent;
  if (
    parent instanceof SNElement &&
    computedOf(parent, "user-select") === "none"
  )
    return null;
  const start = Object.is(range.startContainer, node) ? range.startOffset : 0;
  const end = Object.is(range.endContainer, node)
    ? range.endOffset
    : node.data.length;
  return node.data.slice(start, end);
}

function collectTextData(
  node: SNText,
  out: TextBuilder,
  parent: SNElement,
  range?: Range,
): void {
  const data = range == null ? node.data : rangeSlice(node, range);
  if (data != null) collectTextNode(data, out, parent);
}

function collectText(
  node: SNNode,
  out: TextBuilder,
  parent: SNElement,
  range?: Range,
): void {
  if (range != null && !range.intersectsNode(treeNode(node))) return;
  if (node instanceof SNText) {
    collectTextData(node, out, parent, range);
    return;
  }
  if (!(node instanceof SNElement)) return;
  const display = computedOf(node, "display");
  if (display === "none") return;
  if (node.tag === "br") {
    if (computedOf(node, "visibility") === "visible") out.endLine("\n");
    return;
  }
  const breaks = node.tag === "p" ? 2 : Number(BLOCK_DISPLAYS.has(display));
  out.lineBreaks(breaks);
  for (const child of node.nodes()) collectText(child, out, node, range);
  if (display === "table-cell" && node.nextElementSibling != null)
    out.endLine("\t");
  out.lineBreaks(breaks);
}

function isRendered(element: SNElement): boolean {
  if (!element.isConnected) return false;
  bridge.flush();
  for (
    let current: SNElement | null = element;
    current != null;
    current = current.parentElement
  )
    if (computedOf(current, "display") === "none") return false;
  return true;
}

export function rangeText(range: Range, isOriginal = false): string {
  const root = snNode(range.commonAncestorContainer);
  const parent = root instanceof SNElement ? root : root.parent;
  if (!(parent instanceof SNElement) || !isRendered(parent))
    return range.toString();
  const out = new TextBuilder(isOriginal);
  const start = snNode(range.startContainer);
  if (
    start instanceof SNText &&
    start.data.slice(0, range.startOffset).trim() !== ""
  )
    out.continueLine();
  if (root instanceof SNElement)
    for (const child of root.nodes()) collectText(child, out, root, range);
  else collectText(root, out, parent, range);
  return out.text;
}

selectionHooks.text = (range) => rangeText(range);

function isCollapsedAway(node: SNText): boolean {
  if (node.data.trim() !== "") return false;
  const found = textQuery<Array<Array<number>>>({
    op: "rects",
    parts: [[node.nodeId, 0, node.data.length]],
  });
  return (found?.[0]?.length ?? 0) === 0;
}

function rangeMarkup(node: SNNode, range: Range): string {
  if (!range.intersectsNode(treeNode(node))) return "";
  if (node instanceof SNText) {
    const data = rangeSlice(node, range);
    return data == null || isCollapsedAway(node) ? "" : escapeText(data);
  }
  if (!(node instanceof SNElement) || computedOf(node, "display") === "none")
    return "";
  const open = openTag(node);
  if (VOID_TAGS.has(node.tag)) return open;
  const inner = [...node.nodes()]
    .map((child) => rangeMarkup(child, range))
    .join("");
  if (inner === "" && computedOf(node, "user-select") === "none") return "";
  return `${open}${inner}</${node.tag}>`;
}

export function rangeHtml(range: Range): string {
  const root = snNode(range.commonAncestorContainer);
  if (!(root instanceof SNElement)) return rangeMarkup(root, range);
  return [...root.nodes()].map((child) => rangeMarkup(child, range)).join("");
}

function renderedText(element: SNElement): string {
  if (!isRendered(element)) return textOf(element);
  const out = new TextBuilder();
  for (const child of element.nodes()) collectText(child, out, element);
  return out.text;
}

function* descendants(root: SNParent): Generator<SNElement> {
  for (const child of root.nodes()) {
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
  isRecorded = true,
): void {
  if (isRecorded && (text != null || element.attributes.has(name)))
    queueAttribute(element, name, element.attributes.get(name) ?? null);
  if (text == null) {
    if (!element.attributes.has(name)) return;
    element.attributes.delete(name);
    bridge.emit(OP.removeAttribute, element.nodeId, bridge.string(name));
    if (
      name === "tabindex" &&
      focus.element === element &&
      !isFocusable(element)
    ) {
      focus.element = null;
      setFocusState(element, 0);
    }
    if (name === "style" || name === "media") styleChanged(element);
    attributeChanged(element, name, null);
    return;
  }
  if (element.attributes.get(name) === text) return;
  element.attributes.set(name, text);
  attributeChanged(element, name, text);
  if (name === "src" && element.tag === "img") element.complete = text === "";
  if (name === "style") bridge.syncBase();
  bridge.emit(
    OP.setAttribute,
    element.nodeId,
    bridge.string(name),
    bridge.string(text),
  );
}

function isPropertyBacked(element: SNElement, name: string): boolean {
  if (name === "value")
    return element.tag === "input" || element.tag === "textarea";
  if (name === "checked") return element.tag === "input";
  return name === "selected" && element.tag === "option";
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
      `node ${node.nodeId} was destroyed and cannot be inserted again`,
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

function placeNode(
  parent: SNParent,
  node: SNChild,
  anchor: SNChild | null,
  isMoveRecorded: boolean,
): void {
  if (node.contains(parent))
    throw new DOMException(
      "The new child element contains the parent.",
      "HierarchyRequestError",
    );
  const previous = node.parent;
  if (previous != null) {
    if (isMoveRecorded)
      queueChildList(previous, [], [node], node.prev, node.next);
    keepObserving(node, previous);
    rangesRemoving(node, previous);
  }
  attach(parent, node, anchor);
  rangesInserted(node, parent);
  bridge.emit(OP.insert, parent.nodeId, node.nodeId, anchor?.nodeId ?? NONE);
  markValidity();
  sheetTextChanged(previous);
  styleChanged(node);
}

function insertNodes(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  anchor: SNChild | null,
  isRecorded = true,
): Array<SNChild> {
  const nodes: Array<SNChild> = [];
  const emptied = new Set<SNParent>();
  for (const item of items) {
    if (!(item instanceof SNFragment)) {
      nodes.push(item);
      continue;
    }
    const children = [...item.nodes()];
    queueChildList(item, [], children, null, null);
    emptied.add(item);
    nodes.push(...children);
  }
  for (const node of nodes)
    placeNode(
      parent,
      node,
      anchor,
      node.parent == null || !emptied.has(node.parent),
    );
  if (isRecorded)
    queueChildList(parent, nodes, [], nodes[0]?.prev ?? null, anchor);
  return nodes;
}

export function insertNode(
  parent: SNParent,
  node: SNChild | SNFragment,
  anchor: SNChild | null,
): void {
  insertNodes(parent, [node], anchor);
}

function replaceAll(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
): void {
  const removed = [...parent.nodes()];
  for (const child of removed) removeNode(child, false);
  const added = insertNodes(parent, items, null, false);
  queueChildList(parent, added, removed, null, null);
}

function replaceNode(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  old: SNChild,
): void {
  const { prev } = old;
  let anchor = old.next;
  while (anchor != null && items.includes(anchor)) anchor = anchor.next;
  removeNode(old, false);
  const added = insertNodes(parent, items, anchor, false);
  queueChildList(parent, added, [old], prev, anchor);
}

export function removeNode(node: SNChild, isRecorded = true): void {
  if (focus.element != null && node.contains(focus.element)) {
    const lost = focus.element;
    focus.element = null;
    if (lost.isTextControl) nativeHost()?.blur?.(lost.nodeId);
  }
  const { parent } = node;
  if (parent != null) {
    if (isRecorded) queueChildList(parent, [], [node], node.prev, node.next);
    keepObserving(node, parent);
    rangesRemoving(node, parent);
  }
  detach(node);
  bridge.removed(node);
  bridge.emit(OP.remove, node.nodeId);
  markValidity();
  sheetTextChanged(parent);
  styleChanged(node);
}

const sheets = new Map<SNElement, number>();

function sheetTextChanged(parent: SNParent | null): void {
  if (parent instanceof SNElement && parent.tag === "style") syncSheet(parent);
}

function styleChanged(node: SNNode): void {
  if (node instanceof SNElement && node.tag !== "style") {
    for (const element of descendants(node))
      if (element.tag === "style") syncSheet(element);
    return;
  }
  let current: SNNode | null = node;
  while (
    current != null &&
    !(current instanceof SNElement && current.tag === "style")
  )
    current = current.parent;
  if (current instanceof SNElement) syncSheet(current);
}

function syncSheet(style: SNElement): void {
  const previous = sheets.get(style);
  if (previous != null) {
    sheets.delete(style);
    bridge.removeSheet(previous);
  }
  if (!style.isConnected) return;
  const css = textOf(style);
  if (css.trim() !== "") sheets.set(style, bridge.addSheet(css));
}

function formControls(form: SNElement): Array<SNElement> {
  return [...descendants(html)].filter(
    (element) =>
      element.form === form &&
      [
        "button",
        "fieldset",
        "input",
        "object",
        "output",
        "select",
        "textarea",
      ].includes(element.tag),
  );
}

function controlEntries(
  control: SNElement,
  name: string,
  submitter: SNElement | null,
): Array<[string, string | File]> {
  if (
    control.tag === "button" ||
    ["submit", "image", "reset", "button"].includes(control.type)
  )
    return control === submitter && !["reset", "button"].includes(control.type)
      ? [[name, control.value]]
      : [];
  if (control.tag === "select")
    return control.selectedOptions.map((option) => [name, option.value]);
  if (control.tag === "textarea")
    return [[name, control.value.replaceAll(/\r\n?/g, "\n")]];
  switch (control.type) {
    case "checkbox":
    case "radio": {
      return control.checked
        ? [[name, control.attributes.get("value") ?? "on"]]
        : [];
    }
    case "file": {
      const files = [...(control.files ?? [])];
      return files.length === 0
        ? [[name, new File([], "", { type: "application/octet-stream" })]]
        : files.map((file) => [name, file]);
    }
    default: {
      return [[name, control.value]];
    }
  }
}

function formEntries(
  form: SNElement,
  submitter: SNElement | null,
): Array<[string, string | File]> {
  const entries: Array<[string, string | File]> = [];
  for (const control of formControls(form)) {
    const name = control.attributes.get("name");
    if (
      name == null ||
      name === "" ||
      control.disabled ||
      closest(control, (element) => element.tag === "datalist") != null
    )
      continue;
    entries.push(...controlEntries(control, name, submitter));
  }
  return entries;
}

function formMethod(value: string): string {
  const method = value.toLowerCase();
  return method === "post" || method === "dialog" ? method : "get";
}

function formEnctype(value: string): string {
  const type = value.toLowerCase();
  return type === "multipart/form-data" || type === "text/plain"
    ? type
    : "application/x-www-form-urlencoded";
}

function formTarget(
  form: SNElement,
  submitter: SNElement | null,
): { action: string; method: string } {
  const action = submitter?.attributes.get("formaction");
  const method = submitter?.attributes.get("formmethod")?.toLowerCase();
  return {
    action: action == null ? form.action : resolveURL(action),
    method: method === "post" || method === "get" ? method : form.method,
  };
}

export type FormPost = {
  form: SNElement;
  action: URL;
  enctype: string;
  body: BodyInit;
};

const formPosts: { didHandle: ((post: FormPost) => boolean) | null } = {
  didHandle: null,
};

export function handleFormPosts(didHandle: (post: FormPost) => boolean): void {
  formPosts.didHandle = didHandle;
}

function formSubmitted(form: SNElement, submitter: SNElement | null): void {
  const { action, method } = formTarget(form, submitter);
  const params = new URLSearchParams(
    formEntries(form, submitter).map(([name, value]) => [
      name,
      typeof value === "string" ? value : value.name,
    ]),
  );
  if (method === "get") {
    const url = new URL(action);
    url.search = params.toString();
    navigateTo(url.href);
    return;
  }
  if (method !== "post") return;
  const enctype = submitter?.attributes.has("formenctype")
    ? formEnctype(submitter.attributes.get("formenctype") ?? "")
    : form.enctype;
  const body = (
    enctype === "multipart/form-data"
      ? new FormData(form, submitter ?? undefined)
      : params
  ) as BodyInit;
  if (formPosts.didHandle?.({ form, action: new URL(action), enctype, body }))
    return;
  void fetch(action, { method: "POST", body }).then((response) => {
    navigateTo(response.url === "" ? action : response.url);
  });
}

function navigateTo(url: string): void {
  const location: unknown = Reflect.get(globalThis, "location");
  if (location != null && typeof location === "object" && "assign" in location)
    (location as { assign: (url: string) => void }).assign(url);
}

function followLink(anchor: SNElement): void {
  if (anchor.hasAttribute("download")) return;
  const href = anchor.href;
  if (href === "") return;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  const target = anchor.attributes.get("target") ?? "";
  const here = new URL(document.URL);
  if (url.origin !== here.origin || (target !== "" && target !== "_self")) {
    nativeHost()?.openURL?.(url.href);
    return;
  }
  navigateTo(url.href);
}

function* nodesInOrder(root: SNParent): Generator<SNNode> {
  yield root;
  for (const child of root.nodes()) {
    if (child instanceof SNElement) yield* nodesInOrder(child);
    else yield child;
  }
}

function titleElement(): SNElement | undefined {
  for (const node of nodesInOrder(head)) {
    if (node instanceof SNElement && node.localName === "title") return node;
  }
  return undefined;
}

function invalidSelector(
  method: string,
  owner: string,
  selector: string,
): DOMException {
  return new DOMException(
    `Failed to execute '${method}' on '${owner}': '${selector}' is not a valid selector.`,
    "SyntaxError",
  );
}

function queryAll(
  scope: SNParent,
  selector: string,
  method: string,
  owner = scope instanceof SNElement ? "Element" : "DocumentFragment",
): Array<SNElement> {
  const host = nativeHost();
  if (host?.query == null) throw new Error("querying needs a connected host");
  bridge.flush();
  const ids = host.query(scope.nodeId, selector);
  if (ids == null) throw invalidSelector(method, owner, selector);
  const found: Array<SNElement> = [];
  for (const id of ids) {
    const element = id === html.nodeId ? html : bridge.element(id);
    if (element != null) found.push(element);
  }
  return found;
}

function doesMatch(
  element: SNElement,
  selector: string,
  method: string,
  owner = "Element",
): boolean {
  const host = nativeHost();
  if (host?.matches == null) throw new Error("matching needs a connected host");
  bridge.flush();
  const isMatch = host.matches(element.nodeId, selector);
  if (isMatch == null) throw invalidSelector(method, owner, selector);
  return isMatch;
}

function documentQuery(selector: string, method: string): Array<SNElement> {
  const found = queryAll(html, selector, method, "Document");
  return doesMatch(html, selector, method, "Document")
    ? [html, ...found]
    : found;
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

const FOCUS = 4;
const FOCUS_VISIBLE = 8;
const VALID = 16;
const INVALID = 32;
const USER_VALIDITY = 64;
const IN_RANGE = 128;
const OUT_OF_RANGE = 256;
const UNVALIDATED_INPUTS = new Set(["hidden", "reset", "image", "button"]);
const TEXT_ENTRY = new Set([
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
]);
const NEVER_MISSING = new Set([
  "range",
  "color",
  "hidden",
  "submit",
  "image",
  "reset",
  "button",
]);

function markValidity(): void {
  if (validated.size > 0) validation.isStale = true;
}

function attributeChanged(
  element: SNElement,
  name: string,
  text: string | null,
): void {
  if (name === "value" && !element.isValueDirty) element.valueDefault = text;
  attributeWatchers.get(element.tag)?.(element, name);
  if (
    VALIDATED_TAGS.has(element.tag) ||
    element.tag === "option" ||
    element.tag === "optgroup"
  )
    markValidity();
}

function isDisabledControl(element: SNElement): boolean {
  if (element.attributes.has("disabled")) return true;
  let child: SNElement = element;
  for (
    let parent = element.parent;
    parent instanceof SNElement;
    parent = parent.parent
  ) {
    if (
      parent.tag === "fieldset" &&
      parent.attributes.has("disabled") &&
      parent.children.find((candidate) => candidate.tag === "legend") !== child
    )
      return true;
    child = parent;
  }
  return false;
}

function willValidate(element: SNElement): boolean {
  switch (element.tag) {
    case "input": {
      if (
        UNVALIDATED_INPUTS.has(element.type) ||
        element.attributes.has("readonly")
      )
        return false;
      break;
    }
    case "textarea": {
      if (element.attributes.has("readonly")) return false;
      break;
    }
    case "select": {
      break;
    }
    case "button": {
      if (element.type !== "submit") return false;
      break;
    }
    default: {
      return false;
    }
  }
  return (
    !isDisabledControl(element) &&
    closest(element, (ancestor) => ancestor.tag === "datalist") == null
  );
}

function isPlaceholderSelected(select: SNElement): boolean {
  const [selected] = select.selectedOptions;
  if (selected == null) return true;
  const size = Number(select.attributes.get("size") ?? 1);
  if (size > 1 || select.hasAttribute("multiple")) return false;
  const [first] = select.options;
  return selected === first && first.parent === select && first.value === "";
}

function isMissing(element: SNElement): boolean {
  const isRequired = element.attributes.has("required");
  if (
    (element.tag === "textarea" ||
      (element.tag === "input" && TEXT_ENTRY.has(element.type))) &&
    (isDisabledControl(element) || element.attributes.has("readonly"))
  )
    return false;
  if (element.tag === "select")
    return isRequired && isPlaceholderSelected(element);
  if (element.tag === "textarea") return isRequired && element.value === "";
  if (element.tag !== "input" || NEVER_MISSING.has(element.type)) return false;
  switch (element.type) {
    case "radio": {
      const name = element.attributes.get("name");
      if (name == null || name === "") return false;
      const group = radioGroup(element);
      return (
        group.some((radio) => radio.attributes.has("required")) &&
        group.every((radio) => !radio.checked)
      );
    }
    case "checkbox": {
      return isRequired && !element.checked;
    }
    case "file": {
      return isRequired && (element.files?.length ?? 0) === 0;
    }
    default: {
      return isRequired && element.value === "";
    }
  }
}

function validityOf(element: SNElement): Validity {
  if (!["input", "select", "textarea", "button"].includes(element.tag))
    return { flags: new Set(), message: "" };
  return validate({
    type: element.type,
    tag: element.tag,
    value: element.value,
    rawValue: element.attributes.get("value") ?? "",
    defaultValue: element.valueDefault,
    attributes: element.attributes,
    isMissing: isMissing(element),
    isUserEdited: element.isUserEdited,
    customMessage: element.customValidity,
  });
}

function controlState(element: SNElement): number {
  if (!willValidate(element)) return 0;
  let state = validityOf(element).flags.size === 0 ? VALID : INVALID;
  if (element.hasUserValidity) state |= USER_VALIDITY;
  if (element.tag !== "input") return state;
  const range = rangeState(
    element.type,
    element.value,
    element.attributes,
    element.valueDefault,
  );
  if (range === "in") state |= IN_RANGE;
  else if (range === "out") state |= OUT_OF_RANGE;
  return state;
}

function updateValidityState(element: SNElement, state: number): void {
  if (element.validityState === state) return;
  element.validityState = state;
  emitState(element);
}

function syncValidity(): void {
  if (!validation.isStale) return;
  validation.isStale = false;
  const invalid: Array<SNElement> = [];
  const owners: Array<SNElement> = [];
  for (const element of validated) {
    if (element.isDestroyed) {
      validated.delete(element);
      continue;
    }
    if (element.tag === "form" || element.tag === "fieldset") {
      owners.push(element);
      continue;
    }
    const state = controlState(element);
    if ((state & INVALID) !== 0) invalid.push(element);
    updateValidityState(element, state);
  }
  for (const owner of owners) {
    const isInvalid = invalid.some((control) =>
      owner.tag === "form" ? control.form === owner : isInside(owner, control),
    );
    updateValidityState(owner, isInvalid ? INVALID : VALID);
  }
}

type Check = "valid" | "handled" | "unhandled";

function checkControl(element: SNElement): Check {
  if (!willValidate(element) || validityOf(element).flags.size === 0)
    return "valid";
  const event = fire(element, "invalid", { cancelable: true });
  return event.defaultPrevented ? "handled" : "unhandled";
}

function invalidControls(form: SNElement): Array<[SNElement, Check]> {
  const invalid: Array<[SNElement, Check]> = [];
  for (const control of formControls(form)) {
    const check = checkControl(control);
    if (check !== "valid") invalid.push([control, check]);
  }
  return invalid;
}

const bubble: { id: number | null } = { id: null };

function hideBubble(): void {
  if (bubble.id == null) return;
  callHost("bubble.hide", bubble.id);
  bubble.id = null;
}

function reveal(element: SNElement): void {
  focusElement(element, false);
  if (!element.isConnected) return;
  const rect = element.getBoundingClientRect();
  const height = nativeHost()?.viewport?.()[1] ?? 0;
  if (rect.top < 0 || rect.bottom > height) element.scrollIntoView();
  hideBubble();
  bubble.id = element.nodeId;
  const anchor = element.getBoundingClientRect();
  callHost("bubble.show", element.nodeId, {
    message: element.validationMessage,
    x: anchor.x,
    y: anchor.y,
    width: anchor.width,
    height: anchor.height,
  });
}

function isValidAfterReport(form: SNElement): boolean {
  const invalid = invalidControls(form);
  const first = invalid.find(([, check]) => check === "unhandled");
  if (first != null) reveal(first[0]);
  return invalid.length === 0;
}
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
  if (
    element.disabled ||
    !isConnected(element) ||
    closest(element, (ancestor) => ancestor.attributes.has("inert")) != null
  )
    return false;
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
    case "summary": {
      return detailsOf(element) != null;
    }
    default: {
      return false;
    }
  }
}

function detailsOf(summary: SNElement): SNElement | null {
  const details = summary.parent;
  if (!(details instanceof SNElement) || details.tag !== "details") return null;
  const first = details.children.find(
    (child) => child instanceof SNElement && child.tag === "summary",
  );
  return first === summary ? details : null;
}

type FireInit = EventInit & {
  key?: string;
  shiftKey?: boolean;
  keyCode?: number;
  data?: string | null;
  inputType?: string;
  relatedTarget?: SNElement | null;
  submitter?: SNElement | null;
  pointerId?: number;
  buttons?: number;
  button?: number;
  clientX?: number;
  clientY?: number;
  screenX?: number;
  screenY?: number;
};

const EVENT_KINDS = new Map<string, string>([
  ["focus", "focus"],
  ["blur", "focus"],
  ["focusin", "focus"],
  ["focusout", "focus"],
  ["keydown", "key"],
  ["keyup", "key"],
  ["keypress", "key"],
  ["input", "input"],
  ["beforeinput", "input"],
  ["submit", "submit"],
  ["click", "mouse"],
  ["dblclick", "mouse"],
  ["contextmenu", "mouse"],
]);

function createEvent(type: string, init: FireInit): Event {
  const kind =
    EVENT_KINDS.get(type) ??
    (type.startsWith("pointer") ? "pointer" : undefined) ??
    (type.startsWith("mouse") ? "mouse" : "event");
  switch (kind) {
    case "focus": {
      return new FocusEvent(type, init);
    }
    case "key": {
      return new KeyboardEvent(type, {
        ...init,
        code: init.key === "Unidentified" ? "" : (init.key ?? ""),
      });
    }
    case "input": {
      return new InputEvent(type, init);
    }
    case "submit": {
      return new SubmitEvent(type, init);
    }
    case "pointer": {
      return new PointerEvent(type, {
        ...init,
        pointerType: "touch",
        isPrimary: true,
      });
    }
    case "mouse": {
      return new MouseEvent(type, { ...init, detail: 1 });
    }
    default: {
      return new Event(type, init);
    }
  }
}

function fire(target: SNElement, type: string, init: FireInit = {}): Event {
  const event = createEvent(type, init);
  event.isTrusted = true;
  dispatch(target, event);
  return event;
}

function fireChange(element: SNElement): void {
  element.hasUserValidity = true;
  markValidity();
  fire(element, "change", { bubbles: true });
}

function commitChange(element: SNElement): void {
  if (!element.isTextControl || !focus.isEdited) return;
  focus.isEdited = false;
  fireChange(element);
}

function focusElement(
  next: SNElement | null,
  isFromHost: boolean,
  isKeyboard = false,
): void {
  if (next != null && !isFocusable(next)) return;
  if (next === focus.element) return;
  const previous = focus.element;
  const host = nativeHost();
  if (previous != null) {
    if (bubble.id === previous.nodeId) hideBubble();
    commitChange(previous);
    focus.element = null;
    setFocusState(previous, 0);
    if (!isFromHost && previous.isTextControl && next?.isTextControl !== true)
      host?.blur?.(previous.nodeId);
    fire(previous, "blur", { relatedTarget: next });
    fire(previous, "focusout", { bubbles: true, relatedTarget: next });
  }
  if (next == null || focus.element != null) return;
  focus.element = next;
  focus.isEdited = false;
  setFocusState(
    next,
    FOCUS | (isKeyboard || next.isTextControl ? FOCUS_VISIBLE : 0),
  );
  if (!isFromHost && next.isTextControl) host?.focus?.(next.nodeId);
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
      return ["checkbox", "radio", "submit", "reset", "image", "file"].includes(
        element.type,
      );
    }
    case "button":
    case "label": {
      return true;
    }
    case "a": {
      return element.attributes.has("href");
    }
    case "summary": {
      return detailsOf(element) != null;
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
  if (
    !form.attributes.has("novalidate") &&
    submitter?.attributes.has("formnovalidate") !== true
  ) {
    for (const control of formControls(form)) control.hasUserValidity = true;
    markValidity();
    if (!isValidAfterReport(form)) return;
  }
  const event = fire(form, "submit", {
    bubbles: true,
    cancelable: true,
    submitter,
  });
  if (!event.defaultPrevented) formSubmitted(form, submitter);
}

function reset(form: SNElement): void {
  if (fire(form, "reset", { bubbles: true, cancelable: true }).defaultPrevented)
    return;
  for (const element of descendants(html)) {
    if (element.form !== form) continue;
    if (element.isTextControl)
      element.value =
        element.tag === "input" ? (element.valueDefault ?? "") : "";
    if (element.type === "checkbox" || element.type === "radio")
      element.checked = false;
    element.isValueDirty = false;
    element.hasUserValidity = false;
  }
  markValidity();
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
  if (activator.tag === "a") {
    followLink(activator);
    return;
  }
  if (activator.tag === "summary") {
    const details = detailsOf(activator);
    if (details == null) return;
    details.toggleAttribute("open");
    fire(details, "toggle");
    return;
  }
  if (activator.tag === "label") {
    const control = labeledControl(activator);
    if (control == null || isInside(control, target)) return;
    if (control.isTextControl) focusElement(control, false);
    else click(control);
    return;
  }
  if (activator.tag === "input" && activator.type === "file") {
    pickFiles(activator);
    return;
  }
  const form = activator.form;
  if (form == null || activator.disabled) return;
  if (activator.type === "submit" || activator.type === "image")
    submit(form, activator);
  else if (activator.type === "reset") reset(form);
}

function click(
  target: SNElement,
  isTrusted = true,
  at: FireInit = {},
): Event | null {
  if (target.disabled) return null;
  const activator = closest(target, hasActivation);
  const toggled = toggle(activator);
  const event = new MouseEvent("click", {
    ...at,
    bubbles: true,
    cancelable: true,
    detail: 1,
  });
  event.isTrusted = isTrusted;
  dispatch(target, event);
  if (event.defaultPrevented) {
    toggled?.restore();
    return event;
  }
  if (activator == null) return event;
  if (toggled?.isChanged === true) {
    fire(activator, "input", { bubbles: true });
    fireChange(activator);
  } else if (toggled == null) {
    activateAfterClick(activator, target);
  }
  return event;
}

export type Point = { x: number; y: number };

const TOUCHES: Record<string, string> = {
  pointerdown: "touchstart",
  pointermove: "touchmove",
  pointerup: "touchend",
  pointercancel: "touchcancel",
};

const pointer: {
  target: SNElement | null;
  at: FireInit;
  isMouseSuppressed: boolean;
  isClickSuppressed: boolean;
} = {
  target: null,
  at: {},
  isMouseSuppressed: false,
  isClickSuppressed: false,
};

export function suppressClick(): void {
  pointer.isClickSuppressed = true;
}

function centerOf(target: SNElement): Point {
  const rect = target.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function coordinates(point: Point): FireInit {
  return {
    clientX: point.x,
    clientY: point.y,
    screenX: point.x,
    screenY: point.y,
  };
}

function fireTouch(target: SNElement, type: string, point: Point): Event {
  const touch = new Touch({
    identifier: 1,
    target,
    ...coordinates(point),
    pageX: point.x + scroll("scrollX"),
    pageY: point.y + scroll("scrollY"),
    radiusX: 12,
    radiusY: 12,
    force: 1,
  });
  const isDown = type === "touchstart" || type === "touchmove";
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: type !== "touchcancel",
    touches: isDown ? [touch] : [],
    targetTouches: isDown ? [touch] : [],
    changedTouches: [touch],
  });
  event.isTrusted = true;
  dispatch(target, event);
  return event;
}

function press(target: SNElement, type: string, point: Point): Event {
  if (type === "pointerdown") {
    pointer.target = target;
    pointer.isMouseSuppressed = false;
    pointer.isClickSuppressed = false;
  }
  const captured = pointer.target ?? target;
  pointer.at = coordinates(point);
  const isPressed = type === "pointerdown" || type === "pointermove";
  const event = fire(captured, type, {
    ...pointer.at,
    bubbles: true,
    cancelable: type !== "pointercancel",
    pointerId: 1,
    buttons: isPressed ? 1 : 0,
  });
  const touch = fireTouch(captured, TOUCHES[type] ?? "touchcancel", point);
  if (type === "pointerdown" && event.defaultPrevented)
    pointer.isMouseSuppressed = true;
  if (type !== "pointermove" && touch.defaultPrevented)
    pointer.isClickSuppressed = true;
  if (isPressed) return event;
  pointer.target = null;
  if (type === "pointercancel") {
    pointer.isMouseSuppressed = false;
    pointer.isClickSuppressed = false;
  }
  return event;
}

export function activate(
  target: SNElement,
  type: string,
  point?: Point,
): Event | null {
  if (target.disabled) return null;
  if (type.startsWith("pointer"))
    return press(target, type, point ?? centerOf(pointer.target ?? target));
  if (type !== "click")
    return fire(target, type, { bubbles: true, cancelable: true });
  const at = point == null ? pointer.at : coordinates(point);
  const { isMouseSuppressed, isClickSuppressed } = pointer;
  pointer.isMouseSuppressed = false;
  pointer.isClickSuppressed = false;
  if (isClickSuppressed) return null;
  const mousedown = isMouseSuppressed
    ? null
    : fire(target, "mousedown", {
        ...at,
        bubbles: true,
        cancelable: true,
        buttons: 1,
      });
  if (mousedown != null && !mousedown.defaultPrevented) {
    textHooks.tap(at.clientX ?? 0, at.clientY ?? 0);
    moveFocus(target);
  }
  if (!isMouseSuppressed)
    fire(target, "mouseup", { ...at, bubbles: true, cancelable: true });
  return click(target, true, at);
}

function moveFocus(target: SNElement): void {
  const focusable = closest(target, isFocusable);
  const label = closest(target, (element) => element.tag === "label");
  const isOwnLabel =
    focusable == null &&
    label != null &&
    focus.element != null &&
    labeledControl(label) === focus.element;
  if (!isOwnLabel && (focusable == null || !isInside(focusable, focus.element)))
    focusElement(focusable, false);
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
  const key = {
    bubbles: true,
    cancelable: true,
    key: "Unidentified",
    keyCode: 229,
  };
  fire(element, "keydown", key);
  if (bubble.id === id) hideBubble();
  const selected = element.isSelectable
    ? { ...controlSelection(element) }
    : null;
  const previous = element.value.length;
  element.isValueDirty = true;
  writeAttribute(
    element,
    "value",
    value,
    element.tag !== "input" && element.tag !== "textarea",
  );
  if (selected != null) {
    const caret = selected.end + element.value.length - previous;
    selectControl(element, caret, caret, "none", {
      isSelectFired: false,
      isPushed: false,
    });
  }
  element.isUserEdited = true;
  markValidity();
  if (element === focus.element) focus.isEdited = true;
  fire(element, "input", {
    bubbles: true,
    inputType: "insertText",
    data: null,
  });
  fire(element, "keyup", key);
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
  if (focus.element !== element) hostFocused(element.nodeId);
  const [first = "", ...rest] = text.split("\n");
  const append = (suffix: string): void => {
    hostInput(element.nodeId, element.value + suffix);
    moveCaretToEnd(element);
  };
  if (first !== "") append(first);
  for (const segment of rest) {
    settle();
    const isDefault = shouldInsertKey(element.nodeId, "Enter");
    settle();
    if (isDefault && element.tag === "textarea") append("\n");
    if (segment !== "") append(segment);
  }
  settle();
}

export function clear(): void {
  focus.element = null;
  resetActivation();
  for (const child of body.nodes()) {
    detach(child);
    bridge.removed(child);
    bridge.emit(OP.remove, child.nodeId);
  }
  bridge.flush();
}

export function hostFocused(id: number): void {
  focusElement(id < 0 ? null : (bridge.element(id) ?? null), true);
}

function accessibilityClick(target: SNElement): void {
  const at = coordinates(centerOf(target));
  const down = fire(target, "pointerdown", {
    ...at,
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    buttons: 1,
  });
  const isMouseSuppressed = down.defaultPrevented;
  if (!isMouseSuppressed)
    fire(target, "mousedown", {
      ...at,
      bubbles: true,
      cancelable: true,
      buttons: 1,
    });
  fire(target, "pointerup", {
    ...at,
    bubbles: true,
    cancelable: true,
    pointerId: 1,
  });
  if (!isMouseSuppressed)
    fire(target, "mouseup", { ...at, bubbles: true, cancelable: true });
  click(target, true, at);
}

function setControlValue(element: SNElement, value: string): void {
  element.value = value;
  element.isUserEdited = true;
  fire(element, "input", { bubbles: true });
  fireChange(element);
}

function attributeNumber(
  element: SNElement,
  name: string,
  fallback: number,
): number {
  const raw = element.attributes.get(name) ?? "";
  if (raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function didStepAria(element: SNElement, direction: number): boolean {
  const isVertical =
    element.attributes.get("aria-orientation") === "vertical" ||
    element.attributes.get("role") === "spinbutton";
  const [down, up] = isVertical
    ? ["ArrowDown", "ArrowUp"]
    : ["ArrowLeft", "ArrowRight"];
  const key = direction > 0 ? up : down;
  fire(element, "keydown", { bubbles: true, cancelable: true, key });
  fire(element, "keyup", { bubbles: true, cancelable: true, key });
  return true;
}

function didStepRange(element: SNElement, direction: number): boolean {
  if (element.disabled) return false;
  if (element.tag !== "input" || !["range", "number"].includes(element.type))
    return didStepAria(element, direction);
  if (element.attributes.has("readonly")) return false;
  const isRange = element.type === "range";
  const min = attributeNumber(element, "min", isRange ? 0 : -Infinity);
  const max = Math.max(
    min,
    attributeNumber(element, "max", isRange ? 100 : Infinity),
  );
  const step = attributeNumber(element, "step", 1);
  const current = attributeNumber(
    element,
    "value",
    isRange ? min + (max - min) / 2 : 0,
  );
  const next = Math.min(max, Math.max(min, current + direction * step));
  if (next === current) return false;
  setControlValue(element, String(next));
  return true;
}

function didScrollPage(element: SNElement, dx: number, dy: number): boolean {
  const scroller = element === body ? html : element;
  const [width = 0, height = 0] =
    scroller === html
      ? (nativeHost()?.viewport?.() ?? [0, 0])
      : [scroller.clientWidth, scroller.clientHeight];
  const { x, y } = scroller.scrollPosition;
  scrollWith(
    scroller,
    { x: x + dx * width, y: y + dy * height },
    { kind: "page", dx, dy },
  );
  return true;
}

function didFocus(element: SNElement): boolean {
  focusElement(element, false);
  return focus.element === element;
}

function didClick(element: SNElement): boolean {
  if (element.isTextControl) return didFocus(element);
  if (element.disabled) return false;
  accessibilityClick(element);
  return true;
}

function didToggle(element: SNElement, isExpand: boolean): boolean {
  const isOpen =
    element.tag === "summary"
      ? (detailsOf(element)?.attributes.has("open") ?? false)
      : element.attributes.get("aria-expanded") === "true";
  if (isOpen === isExpand || element.disabled) return false;
  accessibilityClick(element);
  return true;
}

function didSetValue(element: SNElement, value: string): boolean {
  if (
    element.disabled ||
    element.attributes.has("readonly") ||
    !(element.isTextControl || element.type === "range")
  )
    return false;
  setControlValue(element, value);
  return true;
}

const ACTIONS: Record<string, (element: SNElement, value: string) => boolean> =
  {
    click: didClick,
    focus: didFocus,
    blur: (element) => {
      if (focus.element !== element) return false;
      focusElement(null, false);
      return true;
    },
    increment: (element) => didStepRange(element, 1),
    decrement: (element) => didStepRange(element, -1),
    expand: (element) => didToggle(element, true),
    collapse: (element) => didToggle(element, false),
    setValue: didSetValue,
    scrollUp: (element) => didScrollPage(element, 0, -1),
    scrollDown: (element) => didScrollPage(element, 0, 1),
    scrollLeft: (element) => didScrollPage(element, -1, 0),
    scrollRight: (element) => didScrollPage(element, 1, 0),
    scrollIntoView: (element) => {
      element.scrollIntoView();
      return true;
    },
    showContextMenu: (element) => {
      if (element.listenerState === 0) return false;
      fire(element, "contextmenu", {
        ...coordinates(centerOf(element)),
        bubbles: true,
        cancelable: true,
        button: 2,
      });
      return true;
    },
    customAction: (element, value) => {
      const target = bridge.element(Number(value));
      const ids = (element.attributes.get("aria-actions") ?? "").split(/\s+/);
      if (target == null || target.disabled || !ids.includes(target.id))
        return false;
      accessibilityClick(target);
      return true;
    },
    escape: (element) => {
      const target = focus.element ?? element;
      const init = { bubbles: true, cancelable: true, key: "Escape" };
      const down = fire(target, "keydown", init);
      fire(target, "keyup", init);
      return down.defaultPrevented;
    },
  };

export function didTabFocus(isBackward: boolean): boolean {
  const target = focus.element ?? body;
  const init = {
    bubbles: true,
    cancelable: true,
    key: "Tab",
    shiftKey: isBackward,
  };
  const down = fire(target, "keydown", init);
  fire(target, "keyup", init);
  if (down.defaultPrevented) return true;
  const order: Array<SNElement> = [];
  const ids = nativeHost()?.focusOrder?.() ?? [];
  for (const id of ids) {
    const element = bridge.element(id);
    if (element != null) order.push(element);
  }
  if (order.length === 0) return false;
  const index = focus.element == null ? -1 : order.indexOf(focus.element);
  const step = isBackward ? -1 : 1;
  const next =
    index === -1
      ? order.at(isBackward ? -1 : 0)
      : order.at((index + step) % order.length);
  if (next == null) return false;
  focusElement(next, false, true);
  const rect = next.getBoundingClientRect();
  const height = nativeHost()?.viewport?.()[1] ?? 0;
  if (rect.top < 0 || rect.bottom > height) next.scrollIntoView();
  return true;
}

export function didPerformAction(
  id: number,
  action: string,
  value = "",
): boolean {
  const element = id === html.nodeId ? html : bridge.element(id);
  const handler = ACTIONS[action];
  return element != null && (handler?.(element, value) ?? false);
}

function resolveURL(url: string): string {
  try {
    return new URL(url, roots().document.baseURI).href;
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
  followSnap(element);
  for (const listener of layoutListeners) listener();
}

export default createRenderer<{
  fragment: SNFragment;
  element: SNElement;
  text: SNText;
  comment: SNComment;
}>({
  createFragment,
  createElement,
  createText,
  createComment,
  getNodeType(node) {
    return node.kind;
  },
  getText(node) {
    return node.data;
  },
  setText(node, text) {
    node.data = text;
  },
  getAttribute(element, name) {
    return element.attributes.get(name) ?? null;
  },
  setAttribute(element, name, value: unknown) {
    writeAttribute(
      element,
      name,
      attributeText(name, value),
      !isPropertyBacked(element, name),
    );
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
    insertNode(parent, node, anchor);
  },
  remove(node) {
    removeNode(node);
  },
  addEventListener(element, type, handler: unknown, options: unknown) {
    element.addEventListener(
      type,
      handler as (event: Event) => void,
      options as boolean | { capture?: boolean },
    );
  },
  removeEventListener(element, type, handler: unknown, options: unknown) {
    element.removeEventListener(
      type,
      handler as (event: Event) => void,
      options as boolean | { capture?: boolean },
    );
  },
});

installTextSelection();
