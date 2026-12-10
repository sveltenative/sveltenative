import type { DefaultTreeAdapterMap } from "parse5";
import { defaultTreeAdapter, html as parse5, parseFragment } from "parse5";
import { createRenderer } from "svelte/renderer";
import type { FontFaceSet } from "./dom/fonts.ts";
import type { CSSStyleDeclaration } from "./dom/style.ts";
import type { Host } from "./host.ts";
import type { Validity } from "./validity.ts";
import type { EventInit } from "./web/events.ts";
import type { DOMRectList } from "./web/geometry.ts";
import { AttributeMap } from "./dom/attributes.ts";
import { shadowModeError } from "./dom/html-element.ts";
import {
  keepObserving,
  queueAttribute,
  queueCharacterData,
  queueChildList,
} from "./dom/mutation.ts";
import {
  attachRangeDocument,
  controlSelection,
  directionOf,
  moveCaretToEnd,
  onControlSelection,
  queueSelectionChange,
  Range,
  rangesChanged,
  rangesInserted,
  rangesRemoving,
  selectControl,
  Selection,
} from "./dom/selection.ts";
import { inlineStyle } from "./dom/style.ts";
import {
  DOMTokenList,
  HYPERLINK_RELATIONS,
  LINK_RELATIONS,
} from "./dom/token-list.ts";
import { windowTarget } from "./dom/window-target.ts";
import {
  dateTemporal,
  isTemporal,
  pickerLabel,
  serializeTemporal,
} from "./temporal.ts";
import {
  applyStep,
  parseNumber,
  rangeState,
  sanitizeValue,
  stepRange,
  validate,
  ValidityState,
  valueAsNumber,
} from "./validity.ts";
import { attachChannel, callHost, onHostEvent } from "./web/channel.ts";
import {
  consumeActivation,
  dispatch,
  DOMException,
  Event,
  EventTarget,
  FocusEvent,
  FormDataEvent,
  InputEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  resetActivation,
  scroll,
  setShadows,
  SubmitEvent,
  ToggleEvent,
  Touch,
  TouchEvent,
  userActivation,
  withEventHandlers,
} from "./web/events.ts";
import { File, FileList, FormData } from "./web/form-data.ts";
import { DOMRect, rectList } from "./web/geometry.ts";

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
  addScopedSheet: 18,
  attachShadow: 19,
  assignSlot: 20,
  setCustomStates: 21,
  setDefaultAria: 22,
  setTopLayer: 23,
} as const;

const NONE = 0xff_ff_ff_ff;
const CONTEXT_MENU_STATE = 512;
const UNDEFINED_STATE = 1024;
const MODAL_STATE = 2048;
const POPOVER_OPEN_STATE = 4096;
const INDETERMINATE_STATE = 8192;
const REPORTED_INVALID = 16_384;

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
export class ElementSet {
  private readonly refs = new Map<number, WeakRef<SNElement>>();

  get size(): number {
    return this.refs.size;
  }

  add(element: SNElement): void {
    this.refs.set(element.nodeId, new WeakRef(element));
  }

  delete(element: SNElement): void {
    this.refs.delete(element.nodeId);
  }

  has(element: SNElement): boolean {
    return this.get(element.nodeId) === element;
  }

  get(id: number): SNElement | undefined {
    const element = this.refs.get(id)?.deref();
    if (element == null) this.refs.delete(id);
    return element;
  }

  *[Symbol.iterator](): Generator<SNElement> {
    for (const id of this.refs.keys()) {
      const element = this.get(id);
      if (element != null) yield element;
    }
  }
}

const validated = new ElementSet();
const validation = { isStale: false };

const watched = new Map<string, ElementSet>();

const flushStarting = new Set<() => void>();
const shadows = { count: 0 };

export type CustomHooks = {
  isActive: () => boolean;
  isDefined: (element: SNElement) => boolean;
  created: (element: SNElement, isSynchronous: boolean) => void;
  connected: (element: SNElement) => void;
  disconnected: (element: SNElement) => void;
  attributeChanged: (
    element: SNElement,
    name: string,
    previous: string | null,
    value: string | null,
  ) => void;
  enter: () => void;
  leave: () => void;
  formReset: (element: SNElement) => void;
};

export type FormAssociation = { value: unknown; validity: Validity };

const custom: { hooks: CustomHooks | null } = { hooks: null };

export function setCustomHooks(hooks: CustomHooks): void {
  custom.hooks = hooks;
}

export type DialogHooks = {
  isBlocked: (element: SNElement) => boolean;
  didInvoke: (button: SNElement) => boolean;
  didRequestClose: () => boolean;
  pointerDown: (target: SNElement, point: Point) => void;
  pointerUp: (target: SNElement, point: Point) => void;
  submitDialog: (form: SNElement, submitter: SNElement | null) => void;
  removed: () => void;
  retarget: (target: SNElement) => SNElement;
};

const dialogs: { hooks: DialogHooks | null; layer: Array<SNElement> } = {
  hooks: null,
  layer: [],
};

export function setDialogHooks(hooks: DialogHooks): void {
  dialogs.hooks = hooks;
}

export function didRequestClose(): boolean {
  return dialogs.hooks?.didRequestClose() ?? false;
}

export function reacting<T>(run: () => T): T {
  const { hooks } = custom;
  if (hooks == null) return run();
  hooks.enter();
  try {
    return run();
  } finally {
    hooks.leave();
  }
}
const sheetOwners = { changed: (_owner: SNElement): void => {} };

export function beforeFlush(listener: () => void): void {
  flushStarting.add(listener);
}

export function watchSheetOwners(changed: (owner: SNElement) => void): void {
  sheetOwners.changed = changed;
}

export function sheetScope(node: SNNode): number | undefined {
  const root = rootOf(node);
  return root instanceof SNShadowRoot ? root.nodeId : undefined;
}

const shadowCreated = { listener: (_root: SNShadowRoot): void => {} };

export function onShadowRoot(listener: (root: SNShadowRoot) => void): void {
  shadowCreated.listener = listener;
}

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
  private readonly sheets = new Map<
    number,
    { css: string; scope: number | undefined }
  >();
  private readonly elements = new ElementSet();
  readonly flushListeners = new Set<(flushed: Flushed) => void>();

  private emitSheet(id: number, css: string, scope: number | undefined): void {
    if (scope == null) this.emit(OP.addSheet, id, this.string(css));
    else this.emit(OP.addScopedSheet, id, this.string(css), scope);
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
    this.syncBase();
    for (const [id, { css, scope }] of this.sheets)
      this.emitSheet(id, css, scope);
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
    this.elements.add(element);
    return element;
  }

  element(id: number): SNElement | undefined {
    return this.elements.get(id);
  }

  collected(id: number): void {
    this.emit(OP.destroy, id);
  }

  addSheet(css: string, scope: number | undefined): number {
    const id = this.nextSheet++;
    this.sheets.set(id, { css, scope });
    this.syncBase();
    this.emitSheet(id, css, scope);
    return id;
  }

  removeSheet(id: number): void {
    if (!this.sheets.delete(id)) return;
    this.emit(OP.removeSheet, id);
  }

  flush(): void {
    syncValidity();
    for (const listener of flushStarting) listener();
    this.isScheduled = false;
    this.isBaseSynced = false;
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
  }
}

export function onLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
}

const bridge = new Bridge();
const lifetimes = new FinalizationRegistry<number>((id) => {
  bridge.collected(id);
});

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

export function addStyle(css: string, scope?: number): number {
  return bridge.addSheet(css, scope);
}

export function appendStyles(
  effect: (run: () => void) => void,
  anchor: SNNode,
  css: { hash: string; code: string },
): void {
  effect(() => {
    const root = anchor.getRootNode();
    const target = root instanceof SNShadowRoot ? root : roots().document.head;
    if (target.querySelector(`#${css.hash}`) != null) return;
    const style = createElement("style");
    writeAttribute(style, "id", css.hash);
    insertNode(style, createText(css.code), null);
    insertNode(target, style, null);
  });
}

export function removeStyle(id: number): void {
  bridge.removeSheet(id);
}

function emitState(element: SNElement): void {
  bridge.emit(
    OP.setState,
    element.nodeId,
    element.focusState |
      element.validityState |
      element.listenerState |
      element.definedState |
      element.layerState,
  );
}

export function setDefined(element: SNElement, isDefined: boolean): void {
  const state = isDefined ? 0 : UNDEFINED_STATE;
  if (element.definedState === state) return;
  element.definedState = state;
  emitState(element);
}

export function associate(element: SNElement): void {
  element.association ??= {
    value: null,
    validity: { flags: new Set(), message: "" },
  };
  validated.add(element);
  markValidity();
}

export function revalidate(): void {
  markValidity();
}

export function setDefaultAria(
  element: SNElement,
  defaults: Map<string, string>,
): void {
  const lines = [...defaults].map(
    ([name, value]) => `${name}=${value.replaceAll("\n", " ")}`,
  );
  bridge.emit(
    OP.setDefaultAria,
    element.nodeId,
    bridge.string(lines.join("\n")),
  );
}

export function setCustomStates(
  element: SNElement,
  states: Iterable<string>,
): void {
  bridge.emit(
    OP.setCustomStates,
    element.nodeId,
    bridge.string([...states].join(" ")),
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

function interfaceOf(node: SNNode): string {
  if (node instanceof SNElement) return "Element";
  if (node instanceof SNFragment) return "DocumentFragment";
  return "CharacterData";
}

function assertInsertable(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  context: string,
): void {
  for (const item of items)
    if (isShadowIncluding(item, parent))
      throw new DOMException(
        `${context}The new child element contains the parent.`,
        "HierarchyRequestError",
      );
}

function insertChecked(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  anchor: SNChild | null,
  context: string,
): void {
  assertInsertable(parent, items, context);
  insertNodes(parent, items, anchor);
}

function executing(method: string, owner: string): string {
  return `Failed to execute '${method}' on '${owner}': `;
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
  assignedTo: SNElement | null = null;
  manualSlot: SNElement | null = null;
  abstract readonly kind: "element" | "text" | "comment" | "fragment";

  constructor(nodeId: number) {
    super();
    this.nodeId = nodeId;
    lifetimes.register(this, nodeId);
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
    return isConnectedNode(this);
  }

  get assignedSlot(): SNElement | null {
    settleSlots();
    const slot = this.assignedTo;
    if (slot == null) return null;
    const root = rootOf(slot);
    return root instanceof SNShadowRoot && root.mode === "open" ? slot : null;
  }

  get textContent(): string | null {
    return textOf(this);
  }

  set textContent(value: unknown) {
    if (this instanceof SNText || this instanceof SNComment) {
      this.data = value ?? "";
      return;
    }
    replaceAll(
      asParent(this, "textContent"),
      value == null || value === "" ? [] : [createText(String(value))],
    );
  }

  get nodeValue(): string | null {
    return this instanceof SNText || this instanceof SNComment
      ? this.data
      : null;
  }

  set nodeValue(value: unknown) {
    if (this instanceof SNText || this instanceof SNComment)
      this.data = value ?? "";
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

  getRootNode(options?: { composed?: boolean }): SNNode | SNDocument {
    let root = rootOf(this);
    while (options?.composed === true && root instanceof SNShadowRoot)
      root = rootOf(root.host);
    return root;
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
    const parent = asParent(this, "appendChild");
    insertChecked(parent, [node], null, executing("appendChild", "Node"));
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
    insertChecked(parent, [node], reference, executing("insertBefore", "Node"));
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
    const parent = asParent(this, "replaceChild");
    assertInsertable(parent, [node], executing("replaceChild", "Node"));
    if (!Object.is(old.parent, this))
      throw new DOMException(
        "Failed to execute 'replaceChild' on 'Node': The node to be replaced is not a child of this node.",
        "NotFoundError",
      );
    replaceNode(parent, [node], old);
    return old;
  }

  remove(): void {
    if (this.parent != null) removeNode(asChild(this));
  }

  before(...nodes: Array<NodeLike>): void {
    const { parent } = this;
    if (parent == null) return;
    const context = executing("before", interfaceOf(this));
    insertChecked(parent, convertNodes(nodes), asChild(this), context);
  }

  after(...nodes: Array<NodeLike>): void {
    const { parent, next } = this;
    if (parent == null) return;
    const context = executing("after", interfaceOf(this));
    insertChecked(parent, convertNodes(nodes), next, context);
  }

  replaceWith(...nodes: Array<NodeLike>): void {
    const { parent } = this;
    if (parent == null) return;
    const items = convertNodes(nodes);
    assertInsertable(
      parent,
      items,
      executing("replaceWith", interfaceOf(this)),
    );
    replaceNode(parent, items, asChild(this));
  }

  override eventParent(_event: Event): EventTarget | null {
    if (shadows.count > 0) {
      settleSlots();
      if (this.assignedTo != null) return this.assignedTo;
    }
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
    const context = executing("append", interfaceOf(this));
    insertChecked(this as SNParent, convertNodes(nodes), null, context);
  }

  prepend(...nodes: Array<NodeLike>): void {
    const context = executing("prepend", interfaceOf(this));
    insertChecked(this as SNParent, convertNodes(nodes), this.first, context);
  }

  replaceChildren(...nodes: Array<NodeLike>): void {
    const items = convertNodes(nodes);
    const context = executing("replaceChildren", interfaceOf(this));
    assertInsertable(this as SNParent, items, context);
    replaceAll(this as SNParent, items);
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

const INPUT_TYPES = new Set([
  "text",
  "search",
  "tel",
  "url",
  "email",
  "password",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
  "number",
  "range",
  "color",
  "checkbox",
  "radio",
  "file",
  "submit",
  "image",
  "reset",
  "button",
  "hidden",
]);

const BUTTON_TYPES = new Set(["submit", "reset", "button"]);

const CLICK_CONTROLS = new Set(["button", "input", "select", "textarea"]);

const TEXT_ENTRY_TYPES = new Set([...SELECTABLE, "email", "number"]);

const LIST_TYPES = new Set([
  "text",
  "search",
  "url",
  "tel",
  "email",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
  "number",
  "range",
  "color",
]);

const DATE_TYPES = new Set(["date", "month", "week", "time"]);

const NUMERIC_TYPES = new Set([
  ...DATE_TYPES,
  "datetime-local",
  "number",
  "range",
]);

const TYPED_TAGS = new Set(["textarea", "output", "fieldset"]);

const DEFAULT_VALUE_TYPES = new Set([
  "hidden",
  "submit",
  "image",
  "reset",
  "button",
  "checkbox",
  "radio",
  "file",
]);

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
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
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

const focus: {
  element: SNElement | null;
  isEdited: boolean;
  isPointer: boolean;
} = { element: null, isEdited: false, isPointer: false };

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
  private relations: DOMTokenList | null = null;
  private forTokens: DOMTokenList | null = null;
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
  definedState = 0;
  layerState = 0;
  customName: string | null = null;
  association: FormAssociation | null = null;
  validityState = 0;
  customValidity = "";
  isValueDirty = false;
  dirtyValue = "";
  isCheckedDirty = false;
  checkedness = false;
  isIndeterminate = false;
  selectedCoordinate = { x: 0, y: 0 };
  isUserEdited = false;
  hasUserValidity = false;
  shadow: SNShadowRoot | null = null;
  slotNodes: Array<SNChild> = [];
  manualNodes: Array<SNChild> = [];

  constructor(nodeId: number, tag: string) {
    super(nodeId);
    this.tag = tag;
    this.namespaceURI = SVG_TAGS.has(tag) ? SVG_NAMESPACE : HTML_NAMESPACE;
    if (tag === "template")
      Object.defineProperty(this, "content", {
        get: () => this.templateFragment(),
        enumerable: true,
      });
    else if (tag === "meter" || tag === "progress") defineGauge(this);
  }

  private get listedControls(): Array<SNElement> {
    return formControls(this).filter((element) => !isImageButton(element));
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

  private adjacent(
    position: string,
    method: string,
  ): { parent: SNParent; anchor: SNChild | null } | null {
    switch (position.toLowerCase()) {
      case "beforebegin": {
        return this.parent == null
          ? null
          : { parent: this.parent, anchor: this };
      }
      case "afterbegin": {
        return { parent: this, anchor: this.first };
      }
      case "beforeend": {
        return { parent: this, anchor: null };
      }
      case "afterend": {
        return this.parent == null
          ? null
          : { parent: this.parent, anchor: this.next };
      }
      default: {
        throw new DOMException(
          `${executing(method, "Element")}The value provided ('${position}') is not one of 'beforeBegin', 'afterBegin', 'beforeEnd', or 'afterEnd'.`,
          "SyntaxError",
        );
      }
    }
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

  get relList(): DOMTokenList | undefined {
    if (this.relations != null) return this.relations;
    const supported =
      this.localName === "link"
        ? LINK_RELATIONS
        : ["a", "area", "form"].includes(this.localName)
          ? HYPERLINK_RELATIONS
          : null;
    if (supported == null) return undefined;
    this.relations = new DOMTokenList(this, "rel", supported);
    return this.relations;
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

  getHTML(options?: HTMLOptions): string {
    return `${shadowHTML(this, options)}${childrenHTML(this.templateFragment() ?? this, options)}`;
  }

  setHTMLUnsafe(value: string): void {
    replaceAll(this.templateFragment() ?? this, [
      parseHTML(this, value, "body", true),
    ]);
  }

  get shadowRoot(): SNShadowRoot | null {
    return this.shadow?.mode === "open" ? this.shadow : null;
  }

  attachShadow(init: ShadowRootInit): SNShadowRoot {
    return attachShadow(this, init);
  }

  assignedNodes(options?: { flatten?: boolean }): Array<SNChild> {
    settleSlots();
    return options?.flatten === true
      ? flattened(this)
      : rootOf(this) instanceof SNShadowRoot
        ? [...this.slotNodes]
        : [];
  }

  assignedElements(options?: { flatten?: boolean }): Array<SNElement> {
    return this.assignedNodes(options).filter(
      (node): node is SNElement => node instanceof SNElement,
    );
  }

  assign(...nodes: Array<SNChild>): void {
    for (const node of this.manualNodes) node.manualSlot = null;
    const unique = [...new Set(nodes)];
    for (const node of unique) {
      const previous = node.manualSlot;
      if (previous != null && previous !== this)
        previous.manualNodes = previous.manualNodes.filter(
          (other) => other !== node,
        );
      node.manualSlot = this;
    }
    this.manualNodes = unique;
    const root = rootOf(this);
    if (root instanceof SNShadowRoot) markSlots(root);
    for (const node of unique) {
      const host = node.parent;
      if (host instanceof SNElement && host.shadow != null)
        markSlots(host.shadow);
    }
  }

  get outerHTML(): string {
    return serialize(this);
  }

  set outerHTML(value: string) {
    if (this === roots().html)
      throw new DOMException(
        "Failed to set the 'outerHTML' property on 'Element': This element's parent is a Document, which may not be modified.",
        "NoModificationAllowedError",
      );
    const { parent } = this;
    if (parent == null) return;
    replaceNode(
      parent,
      [parseHTML(parent instanceof SNElement ? parent : null, value)],
      this,
    );
  }

  insertAdjacentHTML(position: string, value: string): void {
    const place = this.adjacent(position, "insertAdjacentHTML");
    if (place == null)
      throw new DOMException(
        `${executing("insertAdjacentHTML", "Element")}The element has no parent.`,
        "NoModificationAllowedError",
      );
    const { parent, anchor } = place;
    insertNode(
      parent,
      parseHTML(parent instanceof SNElement ? parent : null, value),
      anchor,
    );
  }

  insertAdjacentElement(position: string, element: unknown): SNElement | null {
    const context = executing("insertAdjacentElement", "Element");
    if (!(element instanceof SNElement))
      throw new TypeError(`${context}parameter 2 is not of type 'Element'.`);
    const place = this.adjacent(position, "insertAdjacentElement");
    if (place == null) return null;
    insertChecked(place.parent, [element], place.anchor, context);
    return element;
  }

  insertAdjacentText(position: string, data: unknown): void {
    const place = this.adjacent(position, "insertAdjacentText");
    if (place != null)
      insertNode(place.parent, createText(String(data)), place.anchor);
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

  get elements(): Array<SNElement> | undefined {
    if (this.tag === "fieldset")
      return [...descendants(this)].filter(
        (element) => isListed(element) && !isImageButton(element),
      );
    return this.tag === "form" ? this.listedControls : undefined;
  }

  get length(): number {
    return this.listedControls.length;
  }

  submit(): void {
    formSubmitted(this, null);
  }

  requestSubmit(submitter: SNElement | null = null): void {
    checkSubmitter(
      this,
      submitter,
      "Failed to execute 'requestSubmit' on 'HTMLFormElement':",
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
    checkSubmitter(this, submitter, "Failed to construct 'FormData':");
    return formEntries(this, submitter);
  }

  fireFormData(formData: object): void {
    fire(this, "formdata", { bubbles: true, formData });
  }

  get htmlFor(): string | DOMTokenList {
    if (this.tag !== "output") return this.attributes.get("for") ?? "";
    this.forTokens ??= new DOMTokenList(this, "for");
    return this.forTokens;
  }

  set htmlFor(value: string) {
    writeAttribute(this, "for", value);
  }

  get text(): string | undefined {
    if (this.tag !== "option") return undefined;
    return textOf(this)
      .replaceAll(/[\t\n\f\r ]+/g, " ")
      .trim();
  }

  set text(value: string) {
    if (this.tag === "option") this.textContent = value;
  }

  get label(): string | undefined {
    const label = this.attributes.get("label");
    if (this.tag === "option")
      return label == null || label === "" ? this.text : label;
    if (this.tag !== "optgroup" && this.tag !== "track") return undefined;
    return label ?? "";
  }

  set label(value: string) {
    writeAttribute(this, "label", value);
  }

  get list(): SNElement | null | undefined {
    if (this.tag !== "input") return undefined;
    const id = this.attributes.get("list");
    if (id == null || !LIST_TYPES.has(this.type)) return null;
    const found = byId(id);
    return found?.tag === "datalist" ? found : null;
  }

  get control(): SNElement | null {
    return this.tag === "label" ? labeledControl(this) : null;
  }

  get labels(): Array<SNElement> | null | undefined {
    if (this.tag === "input" && this.type === "hidden") return null;
    if (!isLabelable(this)) return undefined;
    return [...descendants(roots().html)].filter(
      (element) => element.tag === "label" && labeledControl(element) === this,
    );
  }

  get type(): string {
    const type = this.attributes.get("type")?.toLowerCase() ?? "";
    if (this.tag === "input") return INPUT_TYPES.has(type) ? type : "text";
    if (this.tag === "button") return BUTTON_TYPES.has(type) ? type : "submit";
    return TYPED_TAGS.has(this.tag) ? this.tag : type;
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
    if (this.tag === "textarea")
      return rawValueOf(this).replaceAll(/\r\n?/g, "\n");
    if (this.tag === "output") return textOf(this);
    const value = this.attributes.get("value");
    if (this.tag !== "input") return value ?? "";
    if (this.type === "file") {
      const first = this.fileList?.[0];
      return first == null ? "" : `C:\\fakepath\\${first.name}`;
    }
    if (value == null && (this.type === "checkbox" || this.type === "radio"))
      return "on";
    return sanitizeValue(this.type, rawValueOf(this), this.attributes);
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
    if (this.tag === "output") {
      if (!this.isValueDirty) this.dirtyValue = textOf(this);
      this.isValueDirty = true;
      this.textContent = next;
      return;
    }
    if (!hasLiveValue(this)) {
      writeAttribute(this, "value", next);
      return;
    }
    const previous = this.value;
    this.isUserEdited = false;
    setLiveValue(
      this,
      this.tag === "input"
        ? sanitizeValue(this.type, next, this.attributes)
        : next,
    );
    if (this.isSelectable && this.value !== previous) moveCaretToEnd(this);
  }

  get defaultValue(): string {
    if (this.tag === "output" && this.isValueDirty) return this.dirtyValue;
    if (this.tag === "textarea" || this.tag === "output") return textOf(this);
    return this.attributes.get("value") ?? "";
  }

  set defaultValue(next: string) {
    if (this.tag === "output" && this.isValueDirty) this.dirtyValue = next;
    else if (this.tag === "textarea" || this.tag === "output")
      this.textContent = next;
    else writeAttribute(this, "value", next);
  }

  get valueAsNumber(): number {
    return this.tag === "input" ? valueAsNumber(this.type, this.value) : NaN;
  }

  set valueAsNumber(next: number) {
    const number = next;
    if (number === Infinity || number === -Infinity)
      throw new TypeError(
        "Failed to set the 'valueAsNumber' property on 'HTMLInputElement': The value provided is infinite.",
      );
    if (this.tag !== "input" || !NUMERIC_TYPES.has(this.type))
      throw new DOMException(
        "Failed to set the 'valueAsNumber' property on 'HTMLInputElement': This input element does not support Number values.",
        "InvalidStateError",
      );
    this.value = numericText(this.type, number);
  }

  set valueAsDate(next: unknown) {
    const failure =
      "Failed to set the 'valueAsDate' property on 'HTMLInputElement':";
    if (typeof next !== "object")
      throw new TypeError(`${failure} Failed to convert value to 'object'.`);
    if (next != null && !(next instanceof Date))
      throw new TypeError(`${failure} The provided value is not a Date.`);
    if (this.tag !== "input" || !DATE_TYPES.has(this.type))
      throw new DOMException(
        `${failure} This input element does not support Date values.`,
        "InvalidStateError",
      );
    const time = next == null ? null : dateTemporal(this.type, next.getTime());
    this.value = time == null ? "" : serializeTemporal(this.type, time);
  }

  showPicker(): void {
    const failure = "Failed to execute 'showPicker' on 'HTMLInputElement':";
    if (!isMutable(this))
      throw new DOMException(
        `${failure} HTMLInputElement::showPicker() cannot be used on immutable controls.`,
        "InvalidStateError",
      );
    if (!userActivation.isActive)
      throw new DOMException(
        `${failure} HTMLInputElement::showPicker() requires user activation.`,
        "NotAllowedError",
      );
    showNativePicker(this);
    consumeActivation();
  }

  stepUp(count = 1): void {
    stepInput(this, count, "stepUp");
  }

  stepDown(count = 1): void {
    stepInput(this, -count, "stepDown");
  }

  get valueAsDate(): Date | null {
    if (this.tag !== "input" || !DATE_TYPES.has(this.type)) return null;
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

  get checked(): boolean | undefined {
    return this.tag === "input" ? this.checkedness : undefined;
  }

  set checked(next: boolean) {
    if (this.tag !== "input") return;
    this.isCheckedDirty = true;
    setCheckedness(this, next);
  }

  get defaultChecked(): boolean | undefined {
    return this.tag === "input" ? this.attributes.has("checked") : undefined;
  }

  get indeterminate(): boolean | undefined {
    return this.tag === "input" ? this.isIndeterminate : undefined;
  }

  set indeterminate(next: boolean) {
    if (this.tag !== "input") return;
    this.isIndeterminate = next;
    validation.isStale = true;
  }

  get textLength(): number | undefined {
    return this.tag === "textarea" ? this.value.length : undefined;
  }

  set defaultChecked(next: boolean) {
    writeAttribute(this, "checked", next ? "" : null);
  }

  get disabled(): boolean | undefined {
    return FORM_CONTROLS.has(this.tag)
      ? this.attributes.has("disabled")
      : undefined;
  }

  set disabled(next: boolean) {
    writeAttribute(this, "disabled", next ? "" : null);
  }

  get form(): SNElement | null {
    return formOwner(this);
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

  getBoundingClientRect(): DOMRect {
    bridge.flush();
    const [x = 0, y = 0, width = 0, height = 0] =
      nativeHost()?.rect?.(this.nodeId) ?? [];
    return new DOMRect(x, y, width, height);
  }

  getClientRects(): DOMRectList {
    const rect = this.getBoundingClientRect();
    return rectList(
      rect.width === 0 && rect.height === 0 && !this.isConnected ? [] : [rect],
    );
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
    this.scrollTo(this.scrollLeft, y);
  }

  get scrollLeft(): number {
    return scrollerOf(this).scrollPosition.x;
  }

  set scrollLeft(x: number) {
    this.scrollTo(x, this.scrollTop);
  }

  scrollTo(
    x: number | { left?: number; top?: number; behavior?: string } = {},
    y = 0,
  ): void {
    const scroller = scrollerOf(this);
    const target =
      typeof x === "number"
        ? { x, y }
        : {
            x: x.left ?? scroller.scrollPosition.x,
            y: x.top ?? scroller.scrollPosition.y,
          };
    const [width, height, originX, originY] = contentSize(scroller);
    const position = {
      x: Math.max(
        0 - originX,
        Math.min(target.x, width - scroller.clientWidth - originX),
      ),
      y: Math.max(
        0 - originY,
        Math.min(target.y, height - scroller.clientHeight - originY),
      ),
    };
    scroller.scrollPosition = position;
    nativeHost()?.scrollTo?.(scroller.nodeId, position.x, position.y);
  }

  scroll(
    x: number | { left?: number; top?: number; behavior?: string } = {},
    y = 0,
  ): void {
    this.scrollTo(x, y);
  }

  scrollBy(x: number | { left?: number; top?: number } = {}, y = 0): void {
    const delta = typeof x === "number" ? { left: x, top: y } : x;
    this.scrollTo(
      this.scrollLeft + (delta.left ?? 0),
      this.scrollTop + (delta.top ?? 0),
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
    for (const [scroller, port] of scrollports(this)) {
      const target = this.getBoundingClientRect();
      const dx = alignment(
        target.left,
        target.right,
        port.left,
        port.right,
        inline,
      );
      const dy = alignment(
        target.top,
        target.bottom,
        port.top,
        port.bottom,
        block,
      );
      if (dx !== 0 || dy !== 0)
        scroller.scrollTo(scroller.scrollLeft + dx, scroller.scrollTop + dy);
    }
  }

  focus(): void {
    const { shadow } = this;
    if (shadow?.delegatesFocus !== true) {
      focusElement(this, false);
      return;
    }
    if (focus.element != null && isShadowIncluding(this, focus.element)) return;
    const delegate = focusDelegate(this);
    if (delegate != null) focusElement(delegate, false);
  }

  blur(): void {
    if (focus.element === this) focusElement(null, false);
  }

  click(): void {
    click(this, false);
  }

  animate(keyframes: unknown, options?: unknown): object {
    return animator().animate(this, keyframes, options);
  }

  getAnimations(options?: { subtree?: boolean }): Array<object> {
    return animator().list(this, options?.subtree === true);
  }
}

reflect(SNElement.prototype, {
  title: "string",
  slot: "string",
  lang: "string",
  dir: "string",
  name: "string",
  alt: "string",
  placeholder: "string",
  target: "string",
  formTarget: "string",
  rel: "string",
  download: "string",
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

type HTMLOptions = {
  serializableShadowRoots?: boolean;
  shadowRoots?: Array<SNShadowRoot>;
};

function childrenHTML(node: SNParent, options?: HTMLOptions): string {
  return [...node.nodes()].map((child) => serialize(child, options)).join("");
}

function shadowHTML(element: SNElement, options?: HTMLOptions): string {
  const root = element.shadow;
  if (
    root == null ||
    options == null ||
    !(
      (options.serializableShadowRoots === true && root.serializable) ||
      options.shadowRoots?.includes(root) === true
    )
  )
    return "";
  const flags = [
    root.delegatesFocus ? ' shadowrootdelegatesfocus=""' : "",
    root.serializable ? ' shadowrootserializable=""' : "",
    root.clonable ? ' shadowrootclonable=""' : "",
  ].join("");
  return `<template shadowrootmode="${root.mode}"${flags}>${childrenHTML(root, options)}</template>`;
}

function serialize(node: SNChild, options?: HTMLOptions): string {
  if (node instanceof SNText)
    return node.data
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  if (node instanceof SNComment) return `<!--${node.data}-->`;
  const attributes = [...node.attributes.entries()]
    .map(
      ([name, value]) =>
        ` ${name}="${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`,
    )
    .join("");
  const is =
    node.customName != null && !node.attributes.has("is")
      ? ` is="${node.customName}"`
      : "";
  const open = `<${node.tag}${is}${attributes}>`;
  if (VOID_TAGS.has(node.tag)) return open;
  return `${open}${shadowHTML(node, options)}${childrenHTML(node.templateFragment() ?? node, options)}</${node.tag}>`;
}

export class SNFragment extends SNContainer {
  readonly kind = "fragment";
}

type ShadowRootInit = {
  mode: "open" | "closed";
  delegatesFocus?: boolean;
  slotAssignment?: "named" | "manual";
  clonable?: boolean;
  serializable?: boolean;
};

export class SNShadowRoot extends SNFragment {
  readonly host: SNElement;
  readonly mode: "open" | "closed";
  readonly delegatesFocus: boolean;
  readonly slotAssignment: "named" | "manual";
  readonly clonable: boolean;
  readonly serializable: boolean;
  slots = new Set<SNElement>();
  onslotchange: ((event: Event) => void) | null = null;

  constructor(nodeId: number, host: SNElement, init: ShadowRootInit) {
    super(nodeId);
    this.host = host;
    this.mode = init.mode;
    this.delegatesFocus = init.delegatesFocus === true;
    this.slotAssignment = init.slotAssignment === "manual" ? "manual" : "named";
    this.clonable = init.clonable === true;
    this.serializable = init.serializable === true;
  }

  get innerHTML(): string {
    return childrenHTML(this);
  }

  set innerHTML(value: string) {
    replaceAll(this, [parseHTML(this.host, value)]);
  }

  getHTML(options?: HTMLOptions): string {
    return childrenHTML(this, options);
  }

  setHTMLUnsafe(value: string): void {
    replaceAll(this, [parseHTML(this.host, value, "body", true)]);
  }

  get activeElement(): SNElement | null {
    if (focus.element == null) return null;
    const found = retarget(focus.element, this);
    return found instanceof SNElement && rootOf(found) === this ? found : null;
  }

  getElementById(id: string): SNElement | null {
    for (const element of descendants(this))
      if (element.attributes.get("id") === id) return element;
    return null;
  }

  elementFromPoint(x: number, y: number): SNElement | null {
    const hit = hitElement(x, y);
    if (hit == null) return null;
    const found = retarget(hit, this);
    return found instanceof SNElement && rootOf(found) === this ? found : null;
  }

  override eventParent(event: Event): EventTarget | null {
    const origin = event.dispatchTarget;
    return !event.composed &&
      origin instanceof SNNode &&
      rootOf(origin) === this
      ? null
      : this.host;
  }
}

const SHADOW_HOSTS = new Set([
  "article",
  "aside",
  "blockquote",
  "body",
  "div",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "main",
  "nav",
  "p",
  "section",
  "span",
]);

const RESERVED_NAMES = new Set([
  "annotation-xml",
  "color-profile",
  "font-face",
  "font-face-src",
  "font-face-uri",
  "font-face-format",
  "font-face-name",
  "missing-glyph",
]);

export function isCustomName(name: string): boolean {
  return (
    /^[a-z][\d._a-z\u{B7}\u{C0}-\u{EFFFF}-]*$/u.test(name) &&
    name.includes("-") &&
    !RESERVED_NAMES.has(name)
  );
}

function canHost(element: SNElement): boolean {
  return (
    element.namespaceURI === HTML_NAMESPACE &&
    (SHADOW_HOSTS.has(element.tag) || isCustomName(element.tag))
  );
}

function attachShadow(host: SNElement, init: ShadowRootInit): SNShadowRoot {
  const mode: unknown = init.mode;
  if (mode !== "open" && mode !== "closed") throw shadowModeError(mode);
  if (!canHost(host))
    throw new DOMException(
      "Failed to execute 'attachShadow' on 'Element': This element does not support attachShadow",
      "NotSupportedError",
    );
  if (host.shadow != null)
    throw new DOMException(
      "Failed to execute 'attachShadow' on 'Element': Shadow root cannot be created on a host which already hosts a shadow tree.",
      "NotSupportedError",
    );
  const root = new SNShadowRoot(bridge.id(), host, init);
  host.shadow = root;
  shadows.count += 1;
  bridge.emit(OP.attachShadow, host.nodeId, root.nodeId);
  shadowCreated.listener(root);
  markSlots(root);
  return root;
}

function rootOf(node: SNNode): SNNode | SNDocument {
  let current = node;
  while (current.parent != null) current = current.parent;
  return current === roots().html ? roots().document : current;
}

function composedParent(node: SNNode): SNNode | null {
  return node instanceof SNShadowRoot ? node.host : node.parent;
}

export function isConnectedNode(node: SNNode): boolean {
  let current: SNNode | null = node;
  while (current != null) {
    if (current === roots().html) return true;
    current = composedParent(current);
  }
  return false;
}

function isShadowIncluding(
  ancestor: SNNode | SNDocument,
  node: unknown,
): boolean {
  if (ancestor instanceof SNDocument)
    return (
      node === ancestor || (node instanceof SNNode && isConnectedNode(node))
    );
  let current: SNNode | null = node instanceof SNNode ? node : null;
  while (current != null) {
    if (current === ancestor) return true;
    current = composedParent(current);
  }
  return false;
}

function retarget(target: EventTarget, against: EventTarget): EventTarget {
  let current = target;
  while (current instanceof SNNode) {
    const root = rootOf(current);
    if (!(root instanceof SNShadowRoot) || isShadowIncluding(root, against))
      return current;
    current = root.host;
  }
  return current;
}

function isHidden(target: EventTarget, from: EventTarget): boolean {
  if (!(target instanceof SNNode)) return false;
  const root = rootOf(target);
  if (!(root instanceof SNShadowRoot) || isShadowIncluding(root, from))
    return false;
  return root.mode === "closed" || isHidden(root.host, from);
}

setShadows({
  retarget,
  isHidden,
  isInScope: (target, parent) =>
    !(target instanceof SNNode) ||
    !(parent instanceof SNNode || parent instanceof SNDocument) ||
    isShadowIncluding(rootOf(target), parent),
});

function flatParent(node: SNNode): SNNode | null {
  if (shadows.count > 0) settleSlots();
  return node.assignedTo ?? composedParent(node);
}

function isSlot(node: SNNode): node is SNElement {
  return (
    node instanceof SNElement &&
    node.tag === "slot" &&
    node.namespaceURI === HTML_NAMESPACE
  );
}

function flattened(slot: SNElement): Array<SNChild> {
  if (!(rootOf(slot) instanceof SNShadowRoot)) return [];
  const assigned =
    slot.slotNodes.length > 0
      ? slot.slotNodes
      : [...slot.nodes()].filter(
          (node) => node instanceof SNElement || node instanceof SNText,
        );
  const found: Array<SNChild> = [];
  for (const node of assigned) {
    if (isSlot(node) && rootOf(node) instanceof SNShadowRoot)
      found.push(...flattened(node));
    else found.push(node);
  }
  return found;
}

const slotting = {
  dirty: new Set<SNShadowRoot>(),
  signals: new Set<SNElement>(),
  isScheduled: false,
};

function markSlots(root: SNShadowRoot): void {
  slotting.dirty.add(root);
  scheduleSlots();
}

function scheduleSlots(): void {
  if (slotting.isScheduled) return;
  slotting.isScheduled = true;
  queueMicrotask(() => {
    slotting.isScheduled = false;
    settleSlots();
    const signals = [...slotting.signals];
    slotting.signals.clear();
    for (const slot of signals) {
      const event = new Event("slotchange", { bubbles: true });
      event.isTrusted = true;
      dispatch(slot, event);
    }
  });
}

function slotTreeChanged(parent: SNParent): void {
  if (shadows.count === 0) return;
  if (parent instanceof SNElement && parent.shadow != null)
    markSlots(parent.shadow);
  const root = rootOf(parent);
  if (root instanceof SNShadowRoot) markSlots(root);
}

function slotName(node: SNChild): string | null {
  if (node instanceof SNText) return "";
  if (node instanceof SNElement) return node.attributes.get("slot") ?? "";
  return null;
}

function slotAssignments(
  root: SNShadowRoot,
  slots: Array<SNElement>,
): Map<SNElement, Array<SNChild>> {
  const slottables = [...root.host.nodes()].filter(
    (node) => slotName(node) != null,
  );
  const next = new Map<SNElement, Array<SNChild>>();
  const taken = new Set<string>();
  for (const slot of slots) {
    if (root.slotAssignment === "manual") {
      next.set(
        slot,
        slot.manualNodes.filter((node) => node.parent === root.host),
      );
      continue;
    }
    const name = slot.attributes.get("name") ?? "";
    next.set(
      slot,
      taken.has(name)
        ? []
        : slottables.filter((node) => slotName(node) === name),
    );
    taken.add(name);
  }
  for (const slot of root.slots) if (!next.has(slot)) next.set(slot, []);
  return next;
}

function assignSlots(root: SNShadowRoot): void {
  const slots = [...descendants(root)].filter((element) => isSlot(element));
  const next = slotAssignments(root, slots);
  root.slots = new Set(slots);
  for (const [slot, nodes] of next) {
    const before = slot.slotNodes;
    if (
      before.length === nodes.length &&
      before.every((node, index) => node === nodes[index])
    )
      continue;
    for (const node of before)
      if (node.assignedTo === slot) node.assignedTo = null;
    for (const node of nodes) node.assignedTo = slot;
    slot.slotNodes = nodes;
    bridge.emit(OP.assignSlot, slot.nodeId, NONE);
    for (const node of nodes)
      bridge.emit(OP.assignSlot, slot.nodeId, node.nodeId);
    slotting.signals.add(slot);
    scheduleSlots();
  }
}

function settleSlots(): void {
  while (slotting.dirty.size > 0) {
    const roots = [...slotting.dirty];
    slotting.dirty.clear();
    for (const root of roots) assignSlots(root);
  }
}

function focusDelegate(host: SNElement): SNElement | null {
  const root = host.shadow;
  if (root?.delegatesFocus !== true) return null;
  let first: SNElement | null = null;
  for (const element of descendants(root)) {
    const target =
      element.shadow?.delegatesFocus === true
        ? focusDelegate(element)
        : isFocusable(element)
          ? element
          : null;
    if (target == null) continue;
    if (element.attributes.has("autofocus")) return target;
    first ??= target;
  }
  return first;
}

function hostFocus(element: SNElement, flags: number): void {
  for (const host of hostsOf(element)) setFocusState(host, flags);
}

function hostsOf(element: SNElement | null): Array<SNElement> {
  const hosts: Array<SNElement> = [];
  let root = element == null ? null : rootOf(element);
  while (root instanceof SNShadowRoot) {
    hosts.push(root.host);
    root = rootOf(root.host);
  }
  return hosts;
}

export function* shadowIncluding(root: SNParent): Generator<SNElement> {
  if (root instanceof SNElement && root.shadow != null)
    yield* shadowIncluding(root.shadow);
  for (const child of root.nodes()) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* shadowIncluding(child);
  }
}

flushStarting.add(settleSlots);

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

  set data(text: unknown) {
    const next = String(text);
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

  set data(text: unknown) {
    queueCharacterData(this, this.value);
    this.value = String(text);
    rangesChanged(this, this.value.length);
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
    const found = retarget(activeElement(), this);
    return found instanceof SNElement ? found : body;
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
    return node != null && rootOf(node) === this;
  }

  getRootNode(): SNDocument {
    return this;
  }

  createElement(name: string, options?: string | { is?: string }): SNElement {
    const customName =
      typeof options === "object" ? (options.is ?? null) : null;
    return reacting(() => createElement(name.toLowerCase(), true, customName));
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

  importNode<T extends SNNode>(node: T, isDeep = false): SNChild | SNFragment {
    return cloneOf(node, isDeep);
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
    const hit = hitElement(x, y);
    if (hit == null) return null;
    const found = retarget(hit, this);
    return found instanceof SNElement ? found : null;
  }

  getSelection(): Selection {
    return selection;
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

function hitElement(x: number, y: number): SNElement | null {
  bridge.flush();
  const id = nativeHost()?.hitTest?.(x, y);
  return id == null ? null : (bridge.element(id) ?? null);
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

export function watchElements(tag: string): ElementSet {
  const found = watched.get(tag) ?? new ElementSet();
  watched.set(tag, found);
  return found;
}

function createElement(
  name: string,
  isSynchronous = true,
  customName: string | null = null,
): SNElement {
  const element = createBareElement(name);
  element.customName = customName;
  custom.hooks?.created(element, isSynchronous);
  return element;
}

export function createBareElement(name: string): SNElement {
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
  isDeclarative = false,
): SNFragment {
  const namespace =
    context?.namespaceURI === SVG_NAMESPACE ? parse5.NS.SVG : parse5.NS.HTML;
  const parsed = parseFragment(
    defaultTreeAdapter.createElement(context?.tag ?? fallback, namespace, []),
    markup,
    {},
  );
  return reacting(() => {
    const fragment = createFragment();
    buildInto(fragment, parsed.childNodes, isDeclarative);
    return fragment;
  });
}

function declaredShadow(
  host: SNElement,
  node: DefaultTreeAdapterMap["childNode"],
): ShadowRootInit | null {
  if (
    host.shadow != null ||
    !canHost(host) ||
    !defaultTreeAdapter.isElementNode(node) ||
    node.tagName !== "template"
  )
    return null;
  const isSet = (name: string): boolean =>
    node.attrs.some((attribute) => attribute.name === name);
  const mode = node.attrs
    .find((attribute) => attribute.name === "shadowrootmode")
    ?.value.toLowerCase();
  if (mode !== "open" && mode !== "closed") return null;
  return {
    mode,
    delegatesFocus: isSet("shadowrootdelegatesfocus"),
    clonable: isSet("shadowrootclonable"),
    serializable: isSet("shadowrootserializable"),
  };
}

function fromParsed(
  node: DefaultTreeAdapterMap["childNode"],
  isDeclarative = false,
): SNChild | null {
  if (defaultTreeAdapter.isTextNode(node)) return createText(node.value);
  if (defaultTreeAdapter.isCommentNode(node)) return createComment(node.data);
  if (!defaultTreeAdapter.isElementNode(node)) return null;
  const customName =
    node.attrs.find((attribute) => attribute.name === "is")?.value ?? null;
  const element = createElement(node.tagName, false, customName);
  watched.get("script")?.delete(element);
  for (const { name, value, prefix } of node.attrs)
    element.setAttribute(prefix == null ? name : `${prefix}:${name}`, value);
  const children =
    "content" in node ? node.content.childNodes : node.childNodes;
  for (const child of children) {
    const declared = isDeclarative ? declaredShadow(element, child) : null;
    if (declared != null && "content" in child)
      buildInto(
        attachShadow(element, declared),
        child.content.childNodes,
        true,
      );
    else
      buildInto(element.templateFragment() ?? element, [child], isDeclarative);
  }
  return element;
}

function buildInto(
  parent: SNParent,
  nodes: Array<DefaultTreeAdapterMap["childNode"]>,
  isDeclarative: boolean,
): void {
  for (const node of nodes) {
    const built = fromParsed(node, isDeclarative);
    if (built != null) insertNode(parent, built, null);
  }
}

function createFragment(): SNFragment {
  const fragment = new SNFragment(bridge.id());
  bridge.emit(OP.createFragment, fragment.nodeId);
  return fragment;
}

function cloneOf(node: SNNode, isDeep: boolean): SNChild | SNFragment {
  return reacting(() => cloneNow(node, isDeep));
}

function cloneNow(node: SNNode, isDeep: boolean): SNChild | SNFragment {
  if (node instanceof SNText) return createText(node.data);
  if (node instanceof SNComment) return createComment(node.data);
  if (node instanceof SNElement) {
    const copy = createElement(node.tag, false, node.customName);
    for (const [name, value] of node.attributes.entries())
      writeAttribute(copy, name, value);
    copyControlState(node, copy);
    if (node.shadow?.clonable === true) {
      const root = attachShadow(copy, node.shadow);
      copyChildren(node.shadow, root);
    }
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

function computedOf(element: SNElement, property: string): string {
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
  text = "";

  private flush(): void {
    if (this.text !== "" && this.breaks > 0) {
      this.text += "\n".repeat(this.breaks);
      this.isLineStart = true;
    } else if (this.space && !this.isLineStart) this.text += " ";
    this.breaks = 0;
    this.space = false;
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

function collectTextNode(
  node: SNText,
  out: TextBuilder,
  parent: SNElement,
): void {
  if (computedOf(parent, "visibility") !== "visible") {
    out.invisible(node.data);
    return;
  }
  const whitespace = computedOf(parent, "white-space");
  if (whitespace === "pre-line")
    for (const [index, line] of node.data.split("\n").entries()) {
      if (index > 0) out.endLine("\n");
      out.collapsed(line);
    }
  else if (whitespace === "break-spaces" || whitespace.startsWith("pre"))
    out.preserved(node.data);
  else out.collapsed(node.data);
}

function collectText(node: SNNode, out: TextBuilder, parent: SNElement): void {
  if (node instanceof SNText) {
    collectTextNode(node, out, parent);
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
  for (const child of node.nodes()) collectText(child, out, node);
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

function writeAttribute(
  element: SNElement,
  name: string,
  text: string | null,
  isRecorded = true,
): void {
  const previous = element.attributes.get(name) ?? null;
  writeRawAttribute(element, name, text, isRecorded);
  if (
    name === "open" &&
    element.tag === "details" &&
    (previous == null) !== (text == null)
  )
    detailsToggled(element, text != null);
  const { hooks } = custom;
  if (hooks != null && (text != null || previous != null))
    reacting(() => {
      hooks.attributeChanged(
        element,
        name,
        previous,
        element.attributes.get(name) ?? null,
      );
    });
}

function writeRawAttribute(
  element: SNElement,
  name: string,
  text: string | null,
  isRecorded: boolean,
): void {
  if (isRecorded && (text != null || element.attributes.has(name)))
    queueAttribute(element, name, element.attributes.get(name) ?? null);
  if (text == null) {
    if (!element.attributes.has(name)) return;
    element.attributes.delete(name);
    bridgeAttribute(element, name, null);
    if (
      name === "tabindex" &&
      focus.element === element &&
      !isFocusable(element)
    ) {
      focus.element = null;
      setFocusState(element, 0);
    }
    if (name === "style") styleChanged(element);
    slotAttributeChanged(element, name);
    attributeChanged(element, name, null);
    return;
  }
  if (element.attributes.get(name) === text) return;
  element.attributes.set(name, text);
  slotAttributeChanged(element, name);
  attributeChanged(element, name, text);
  if (name === "src" && element.tag === "img") element.complete = text === "";
  if (name === "style") bridge.syncBase();
  bridgeAttribute(element, name, text);
}

function bridgeAttribute(
  element: SNElement,
  name: string,
  text: string | null,
): void {
  if (!isLiveState(element, name)) emitAttribute(element, name, text);
}

function emitAttribute(
  element: SNElement,
  name: string,
  text: string | null,
): void {
  if (name === "value") markPicker(element);
  if (text == null)
    bridge.emit(OP.removeAttribute, element.nodeId, bridge.string(name));
  else
    bridge.emit(
      OP.setAttribute,
      element.nodeId,
      bridge.string(name),
      bridge.string(text),
    );
}

function hasLiveValue(element: SNElement): boolean {
  return (
    element.tag === "textarea" ||
    (element.tag === "input" && !DEFAULT_VALUE_TYPES.has(element.type))
  );
}

function isLiveState(element: SNElement, name: string): boolean {
  if (name === "checked") return element.tag === "input";
  if (name !== "value") return false;
  return (
    element.tag === "textarea" ||
    (element.isValueDirty && hasLiveValue(element))
  );
}

function rawValueOf(element: SNElement): string {
  if (element.isValueDirty && hasLiveValue(element)) return element.dirtyValue;
  if (element.tag === "textarea") return textOf(element);
  return element.attributes.get("value") ?? "";
}

function setLiveValue(element: SNElement, text: string): void {
  const previous = rawValueOf(element);
  element.isValueDirty = true;
  element.dirtyValue = text;
  if (previous === text) return;
  emitAttribute(element, "value", text);
  markValidity();
}

function setCheckedness(element: SNElement, isChecked: boolean): void {
  if (element.checkedness === isChecked) return;
  element.checkedness = isChecked;
  emitAttribute(element, "checked", isChecked ? "" : null);
  if (isChecked && element.type === "radio")
    for (const other of radioGroup(element))
      if (other !== element) setCheckedness(other, false);
  markValidity();
}

function defineGauge(element: SNElement): void {
  const isMeter = element.tag === "meter";
  const numeric = (
    name: string,
    read: () => number,
    write = (value: unknown): void => {
      writeNumber(element, name, value);
    },
  ): PropertyDescriptor => ({ get: read, set: write, configurable: true });
  const meter = (
    key: keyof ReturnType<typeof meterRange>,
  ): PropertyDescriptor => numeric(key, () => meterRange(element)[key]);
  Object.defineProperties(
    element,
    isMeter
      ? {
          value: meter("value"),
          min: meter("min"),
          max: meter("max"),
          low: meter("low"),
          high: meter("high"),
          optimum: meter("optimum"),
        }
      : {
          value: numeric("value", () => {
            const value = parseNumber(element.attributes.get("value")) ?? 0;
            return value < 0 ? 0 : Math.min(value, progressMax(element));
          }),
          max: numeric(
            "max",
            () => progressMax(element),
            (value) => {
              if (writeNumber(element, "max", value, false) > 0)
                writeAttribute(element, "max", String(Number(value)));
            },
          ),
          position: {
            get: () =>
              element.attributes.has("value")
                ? Number(Reflect.get(element, "value")) / progressMax(element)
                : -1,
            configurable: true,
          },
        },
  );
}

function writeNumber(
  element: SNElement,
  name: string,
  value: unknown,
  isWritten = true,
): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(
      `Failed to set the '${name}' property on '${element.tag === "meter" ? "HTMLMeterElement" : "HTMLProgressElement"}': The provided double value is non-finite.`,
    );
  if (isWritten) writeAttribute(element, name, String(number));
  return number;
}

function progressMax(progress: SNElement): number {
  const max = parseNumber(progress.attributes.get("max")) ?? 1;
  return max > 0 ? max : 1;
}

function meterRange(meter: SNElement): {
  value: number;
  min: number;
  max: number;
  low: number;
  high: number;
  optimum: number;
} {
  const read = (name: string, fallback: number): number =>
    parseNumber(meter.attributes.get(name)) ?? fallback;
  const min = read("min", 0);
  const max = Math.max(min, read("max", 1));
  const clamp = (value: number, floor = min): number =>
    Math.min(Math.max(value, floor), max);
  const low = clamp(read("low", min));
  return {
    value: clamp(read("value", 0)),
    min,
    max,
    low,
    high: clamp(read("high", max), low),
    optimum: clamp(read("optimum", (min + max) / 2)),
  };
}

function numericText(type: string, value: number): string {
  if (Number.isNaN(value)) return "";
  return type === "number" || type === "range"
    ? String(value)
    : serializeTemporal(type, value);
}

function stepInput(element: SNElement, count: number, method: string): void {
  const failure = `Failed to execute '${method}' on 'HTMLInputElement':`;
  const { type } = element;
  if (element.tag !== "input" || !NUMERIC_TYPES.has(type))
    throw new DOMException(
      `${failure} This form element is not steppable.`,
      "InvalidStateError",
    );
  const range = stepRange(
    type,
    element.attributes,
    element.attributes.get("value") ?? null,
  );
  if (range.step == null)
    throw new DOMException(
      `${failure} This form element does not have an allowed value step.`,
      "InvalidStateError",
    );
  const steps = Math.trunc(count);
  const next = applyStep(
    element.valueAsNumber,
    Number.isNaN(steps) ? 0 : steps,
    range,
  );
  if (next != null) element.value = numericText(type, next);
}

function typeChanged(element: SNElement): void {
  if (hasLiveValue(element)) {
    setLiveValue(
      element,
      sanitizeValue(element.type, element.dirtyValue, element.attributes),
    );
    return;
  }
  const { dirtyValue } = element;
  element.isValueDirty = false;
  if (dirtyValue !== "") writeAttribute(element, "value", dirtyValue);
}

function copyControlState(from: SNElement, to: SNElement): void {
  if (from.tag !== "input" && from.tag !== "textarea") return;
  if (from.isValueDirty && hasLiveValue(from))
    setLiveValue(to, from.dirtyValue);
  to.isCheckedDirty = from.isCheckedDirty;
  if (to.checkedness === from.checkedness) {
    return;
  }

  to.checkedness = from.checkedness;
  emitAttribute(to, "checked", from.checkedness ? "" : null);
}

function cleanControl(element: SNElement): void {
  const wasDirty = element.isValueDirty && hasLiveValue(element);
  element.isValueDirty = false;
  element.isCheckedDirty = false;
  if (wasDirty)
    emitAttribute(
      element,
      "value",
      element.tag === "textarea"
        ? textOf(element)
        : (element.attributes.get("value") ?? null),
    );
  if (element.tag === "input")
    setCheckedness(element, element.attributes.has("checked"));
}

const setterCache = new WeakMap<object, Set<string>>();

function settersOf(element: SNElement): Set<string> {
  const prototype: unknown = Object.getPrototypeOf(element);
  if (typeof prototype !== "object" || prototype == null) return new Set();
  const cached = setterCache.get(prototype);
  if (cached != null) return cached;
  const found = new Set<string>();
  let current: unknown = element;
  while (
    typeof current === "object" &&
    current != null &&
    current !== SNElement.prototype
  ) {
    const descriptors = Object.entries(
      Object.getOwnPropertyDescriptors(current),
    );
    for (const [key, descriptor] of descriptors)
      if (descriptor.set != null) found.add(key);
    current = Object.getPrototypeOf(current);
  }
  setterCache.set(prototype, found);
  return found;
}

function isCustomProperty(
  element: SNElement,
  name: string,
  value: unknown,
): boolean {
  if (
    name === "style" ||
    (element.customName == null && !element.tag.includes("-"))
  )
    return false;
  return custom.hooks?.isDefined(element) === true
    ? settersOf(element).has(name)
    : typeof value === "object" && value != null;
}

function slotAttributeChanged(element: SNElement, name: string): void {
  if (shadows.count === 0) return;
  if (name === "slot" && element.parent instanceof SNElement)
    slotTreeChanged(element.parent);
  if (name !== "name" || !isSlot(element)) return;
  const root = rootOf(element);
  if (root instanceof SNShadowRoot) markSlots(root);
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
  slotTreeChanged(parent);
  if (node.prev == null) parent.first = node.next;
  else node.prev.next = node.next;
  if (node.next == null) parent.last = node.prev;
  else node.next.prev = node.prev;
  node.parent = null;
  node.next = null;
  node.prev = null;
}

function attach(parent: SNParent, node: SNChild, anchor: SNChild | null): void {
  detach(node);
  const prev = anchor == null ? parent.last : anchor.prev;
  node.parent = parent;
  node.prev = prev;
  node.next = anchor;
  if (prev == null) parent.first = node;
  else prev.next = node;
  if (anchor == null) parent.last = node;
  else anchor.prev = node;
  slotTreeChanged(parent);
}

function customWalk(node: SNChild, visit: (element: SNElement) => void): void {
  if (!(node instanceof SNElement)) return;
  visit(node);
  for (const element of shadowIncluding(node)) visit(element);
}

function placeNode(
  parent: SNParent,
  node: SNChild,
  anchor: SNChild | null,
  isMoveRecorded: boolean,
): void {
  if (isShadowIncluding(node, parent))
    throw new DOMException(
      "The new child element contains the parent.",
      "HierarchyRequestError",
    );
  const previous = node.parent;
  const hooks = custom.hooks?.isActive() === true ? custom.hooks : null;
  if (hooks != null && previous != null && isConnectedNode(node))
    customWalk(node, hooks.disconnected);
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
  if (hooks != null && isConnectedNode(node)) customWalk(node, hooks.connected);
}

function insertNodes(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  anchor: SNChild | null,
  isRecorded = true,
): Array<SNChild> {
  return reacting(() => insertNodesNow(parent, items, anchor, isRecorded));
}

function insertNodesNow(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  anchor: SNChild | null,
  isRecorded: boolean,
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
  reacting(() => {
    const removed = [...parent.nodes()];
    for (const child of removed) removeNode(child, false);
    const added = insertNodes(parent, items, null, false);
    queueChildList(parent, added, removed, null, null);
  });
}

function replaceNode(
  parent: SNParent,
  items: Array<SNChild | SNFragment>,
  old: SNChild,
): void {
  reacting(() => {
    const { prev } = old;
    let anchor = old.next;
    while (anchor != null && items.includes(anchor)) anchor = anchor.next;
    removeNode(old, false);
    const added = insertNodes(parent, items, anchor, false);
    queueChildList(parent, added, [old], prev, anchor);
  });
}

export function removeNode(node: SNChild, isRecorded = true): void {
  reacting(() => {
    removeNodeNow(node, isRecorded);
  });
}

function removeNodeNow(node: SNChild, isRecorded: boolean): void {
  if (focus.element != null && isShadowIncluding(node, focus.element)) {
    const lost = focus.element;
    focus.element = null;
    hostFocus(lost, 0);
    if (lost.isTextControl) nativeHost()?.blur?.(lost.nodeId);
  }
  const { parent } = node;
  if (parent != null) {
    if (isRecorded) queueChildList(parent, [], [node], node.prev, node.next);
    keepObserving(node, parent);
    rangesRemoving(node, parent);
  }
  const hooks = custom.hooks?.isActive() === true ? custom.hooks : null;
  const wasConnected = hooks != null && isConnectedNode(node);
  detach(node);
  bridge.emit(OP.remove, node.nodeId);
  markValidity();
  sheetTextChanged(parent);
  styleChanged(node);
  if (hooks != null && wasConnected) customWalk(node, hooks.disconnected);
  dialogs.hooks?.removed();
}

const SHEET_ATTRIBUTES = new Set(["media", "title", "type", "rel", "href"]);

function isSheetOwner(node: SNNode): node is SNElement {
  return (
    node instanceof SNElement && (node.tag === "style" || node.tag === "link")
  );
}

function sheetTextChanged(parent: SNParent | null): void {
  if (parent instanceof SNElement && parent.tag === "style")
    sheetOwners.changed(parent);
}

function styleChanged(node: SNNode): void {
  if (node instanceof SNElement && node.tag !== "style") {
    if (node.tag === "link") sheetOwners.changed(node);
    const elements =
      shadows.count === 0 ? descendants(node) : shadowIncluding(node);
    for (const element of elements)
      if (isSheetOwner(element)) sheetOwners.changed(element);
    return;
  }
  let current: SNNode | null = node;
  while (
    current != null &&
    !(current instanceof SNElement && current.tag === "style")
  )
    current = current.parent;
  if (current instanceof SNElement) sheetOwners.changed(current);
}

export function formOwner(element: SNElement): SNElement | null {
  const owner = element.attributes.get("form");
  if (owner != null) {
    const found = byId(owner);
    return found?.tag === "form" ? found : null;
  }
  return closest(element, (ancestor) => ancestor.tag === "form");
}

function associatedEntries(
  control: SNElement,
  value: unknown,
): Array<[string, string | File]> {
  if (value instanceof FormData)
    return [...value.entries()].map(([name, entry]) => [name, entry]);
  const name = control.attributes.get("name") ?? "";
  if (name === "" || (typeof value !== "string" && !(value instanceof File)))
    return [];
  return [[name, value]];
}

const LISTED_TAGS = new Set([
  "button",
  "fieldset",
  "input",
  "object",
  "output",
  "select",
  "textarea",
]);

const SUBMITTABLE_TAGS = new Set(["button", "input", "select", "textarea"]);

function isListed(element: SNElement): boolean {
  return element.association != null || LISTED_TAGS.has(element.tag);
}

function isImageButton(element: SNElement): boolean {
  return element.tag === "input" && element.type === "image";
}

function formControls(form: SNElement): Array<SNElement> {
  return [...descendants(html)].filter(
    (element) => formOwner(element) === form && isListed(element),
  );
}

function imageEntries(
  control: SNElement,
  name: string,
): Array<[string, string]> {
  const prefix = name === "" ? "" : `${name}.`;
  const { x, y } = control.selectedCoordinate;
  return [
    [`${prefix}x`, String(x)],
    [`${prefix}y`, String(y)],
  ];
}

function controlEntries(
  control: SNElement,
  name: string,
  submitter: SNElement | null,
): Array<[string, string | File]> {
  if (isImageButton(control))
    return control === submitter ? imageEntries(control, name) : [];
  if (
    control.tag === "button" ||
    ["submit", "reset", "button"].includes(control.type)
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
    if (control.association != null) {
      if (!isDisabledControl(control))
        entries.push(...associatedEntries(control, control.association.value));
      continue;
    }
    const name = control.attributes.get("name") ?? "";
    if (
      (name === "" && !isImageButton(control)) ||
      !SUBMITTABLE_TAGS.has(control.tag) ||
      isDisabledControl(control) ||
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
    method:
      method != null && ["post", "get", "dialog"].includes(method)
        ? method
        : form.method,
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

function isSubmitButton(element: SNElement): boolean {
  return (
    (element.tag === "button" && element.type === "submit") ||
    (element.tag === "input" &&
      (element.type === "submit" || element.type === "image"))
  );
}

function checkSubmitter(
  form: SNElement,
  submitter: SNElement | null,
  failure: string,
): void {
  if (submitter == null) return;
  if (!(submitter instanceof SNElement) || !isSubmitButton(submitter))
    throw new TypeError(
      `${failure} The specified element is not a submit button.`,
    );
  if (submitter.form !== form)
    throw new DOMException(
      `${failure} The specified element is not owned by this form element.`,
      "NotFoundError",
    );
}

function formSubmitted(form: SNElement, submitter: SNElement | null): void {
  const { action, method } = formTarget(form, submitter);
  if (method === "dialog") {
    dialogs.hooks?.submitDialog(form, submitter);
    return;
  }
  const data = new FormData(form, submitter ?? undefined);
  const params = new URLSearchParams(
    [...data].map(([name, value]) => [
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
  const body = (enctype === "multipart/form-data" ? data : params) as BodyInit;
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

const PICKER_ATTRIBUTES = new Set(["type", "value", "min", "max", "step"]);
const stalePickers = new ElementSet();
const pickerLabels = new WeakMap<SNElement, string>();

function markPicker(element: SNElement): void {
  if (element.tag === "input" && isTemporal(element.type))
    stalePickers.add(element);
}

flushStarting.add(() => {
  for (const element of stalePickers) {
    stalePickers.delete(element);
    if (element.tag !== "input" || !isTemporal(element.type)) continue;
    const label = pickerLabel(element.type, element.value, element.attributes);
    if (pickerLabels.get(element) === label) continue;
    pickerLabels.set(element, label);
    bridge.emit(OP.setLabel, element.nodeId, bridge.string(label));
  }
});

function isPickerType(type: string): boolean {
  return type === "color" || isTemporal(type);
}

const pickerTypes = new WeakMap<SNElement, string>();

function openPicker(input: SNElement): void {
  const attribute = (name: string): string => input.attributes.get(name) ?? "";
  const anchor = input.getBoundingClientRect();
  pickerTypes.set(input, input.type);
  callHost("picker.open", input.nodeId, {
    type: input.type,
    value: input.value,
    min: attribute("min"),
    max: attribute("max"),
    step: attribute("step"),
    x: anchor.x,
    y: anchor.y,
    width: anchor.width,
    height: anchor.height,
  });
}

onHostEvent("picker.picked", (id, { value }) => {
  const input = bridge.element(id);
  if (input == null) return;
  const type = pickerTypes.get(input);
  pickerTypes.delete(input);
  if (
    typeof value !== "string" ||
    value === input.value ||
    !input.isConnected ||
    input.type !== type ||
    !isMutable(input)
  )
    return;
  setControlValue(input, value);
});

function showNativePicker(input: SNElement): void {
  if (input.type === "file") pickFiles(input);
  else if (
    isPickerType(input.type) &&
    isMutable(input) &&
    userActivation.isActive
  )
    openPicker(input);
}

function isMutable(element: SNElement): boolean {
  return !(
    isDisabledControl(element) ||
    (TEXT_ENTRY.has(element.type) && element.attributes.has("readonly"))
  );
}

function attributeChanged(
  element: SNElement,
  name: string,
  text: string | null,
): void {
  if (isSheetOwner(element) && SHEET_ATTRIBUTES.has(name))
    sheetOwners.changed(element);
  if (name === "checked" && element.tag === "input" && !element.isCheckedDirty)
    setCheckedness(element, text != null);
  if (name === "type" && element.tag === "input" && element.isValueDirty)
    typeChanged(element);
  attributeWatchers.get(element.tag)?.(element, name);
  if (PICKER_ATTRIBUTES.has(name)) markPicker(element);
  if (
    VALIDATED_TAGS.has(element.tag) ||
    element.tag === "option" ||
    element.tag === "optgroup"
  )
    markValidity();
}

export function isDisabledControl(element: SNElement): boolean {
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
      if (element.association == null || element.attributes.has("readonly"))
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
  if (element.association != null) return element.association.validity;
  if (!["input", "select", "textarea", "button"].includes(element.tag))
    return { flags: new Set(), message: "" };
  return validate({
    type: element.type,
    tag: element.tag,
    value: element.value,
    rawValue: rawValueOf(element),
    defaultValue: element.attributes.get("value") ?? null,
    attributes: element.attributes,
    isMissing: isMissing(element),
    isUserEdited: element.isUserEdited,
    customMessage: element.customValidity,
  });
}

function controlState(element: SNElement): number {
  if (!willValidate(element)) return 0;
  const { flags } = validityOf(element);
  let state = flags.size === 0 ? VALID : INVALID;
  const isTextEntry =
    element.tag === "textarea" || TEXT_ENTRY_TYPES.has(element.type);
  if (flags.size > (isTextEntry && flags.has("valueMissing") ? 1 : 0))
    state |= REPORTED_INVALID;
  if (element.hasUserValidity) state |= USER_VALIDITY;
  if (element.tag !== "input") return state;
  const range = rangeState(
    element.type,
    element.value,
    element.attributes,
    element.attributes.get("value") ?? null,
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

function radioGroupKey(radio: SNElement): string {
  return `${groupRoot(radio).nodeId}:${radio.attributes.get("name") ?? ""}`;
}

function isIndeterminate(
  element: SNElement,
  checkedGroups: Set<string>,
): boolean {
  if (element.tag !== "input") return false;
  if (element.type === "checkbox") return element.isIndeterminate;
  return (
    element.type === "radio" &&
    !element.checkedness &&
    ((element.attributes.get("name") ?? "") === "" ||
      !checkedGroups.has(radioGroupKey(element)))
  );
}

function syncValidity(): void {
  if (!validation.isStale) return;
  validation.isStale = false;
  const invalid: Array<SNElement> = [];
  const owners: Array<SNElement> = [];
  const checkedGroups = new Set<string>();
  for (const element of validated)
    if (element.checkedness && element.type === "radio")
      checkedGroups.add(radioGroupKey(element));
  for (const element of validated) {
    if (element.tag === "form" || element.tag === "fieldset") {
      owners.push(element);
      continue;
    }
    const state =
      controlState(element) |
      (isIndeterminate(element, checkedGroups) ? INDETERMINATE_STATE : 0);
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
    element.disabled === true ||
    isDisabledFormControl(element) ||
    !isConnectedNode(element) ||
    closest(element, (ancestor) => ancestor.attributes.has("inert")) != null ||
    dialogs.hooks?.isBlocked(element) === true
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
    case "details": {
      return element.children.every((child) => child.tag !== "summary");
    }
    default: {
      return false;
    }
  }
}

const detailsToggles = new Map<
  number,
  { oldState: string; newState: string }
>();

function detailsToggled(details: SNElement, isOpen: boolean): void {
  queueDetailsToggle(details, isOpen);
  const name = details.attributes.get("name") ?? "";
  const root = rootOf(details);
  const scope = root === document ? html : root;
  if (
    isOpen &&
    name !== "" &&
    (scope instanceof SNElement || scope instanceof SNFragment)
  )
    for (const other of descendants(scope))
      if (
        other !== details &&
        other.tag === "details" &&
        other.attributes.get("name") === name
      )
        writeAttribute(other, "open", null);
}

function queueDetailsToggle(details: SNElement, isOpen: boolean): void {
  const newState = isOpen ? "open" : "closed";
  const pending = detailsToggles.get(details.nodeId);
  if (pending != null) {
    pending.newState = newState;
    return;
  }
  detailsToggles.set(details.nodeId, {
    oldState: isOpen ? "closed" : "open",
    newState,
  });
  setTimeout(() => {
    const state = detailsToggles.get(details.nodeId);
    detailsToggles.delete(details.nodeId);
    if (state == null) return;
    const event = new ToggleEvent("toggle", state);
    event.isTrusted = true;
    dispatch(details, event);
  }, 0);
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
  code?: string;
  shiftKey?: boolean;
  repeat?: boolean;
  keyCode?: number;
  charCode?: number;
  detail?: number;
  data?: string | null;
  inputType?: string;
  relatedTarget?: SNElement | null;
  submitter?: SNElement | null;
  formData?: object;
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
  ["formdata", "formdata"],
  ["click", "mouse"],
  ["dblclick", "mouse"],
  ["contextmenu", "mouse"],
]);

const UNCOMPOSED = new Set([
  "change",
  "submit",
  "reset",
  "select",
  "toggle",
  "load",
  "error",
]);

function createEvent(type: string, fired: FireInit): Event {
  const kind =
    EVENT_KINDS.get(type) ??
    (type.startsWith("pointer") ? "pointer" : undefined) ??
    (type.startsWith("mouse") ? "mouse" : "event");
  const init = {
    composed: kind !== "event" && kind !== "submit" && !UNCOMPOSED.has(type),
    ...fired,
  };
  switch (kind) {
    case "focus": {
      return new FocusEvent(type, init);
    }
    case "key": {
      return new KeyboardEvent(type, {
        ...init,
        code:
          init.code ?? (init.key === "Unidentified" ? "" : (init.key ?? "")),
      });
    }
    case "input": {
      return new InputEvent(type, init);
    }
    case "submit": {
      return new SubmitEvent(type, init);
    }
    case "formdata": {
      return new FormDataEvent(type, {
        ...init,
        formData: init.formData ?? {},
      });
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

export function focusTo(element: SNElement): void {
  focusElement(element, false, false, element.tag === "dialog");
}

export function autofocusDelegate(root: SNElement): SNElement | null {
  for (const element of descendants(root)) {
    if (!element.attributes.has("autofocus")) continue;
    const target =
      element.shadow?.delegatesFocus === true
        ? focusDelegate(element)
        : isFocusable(element)
          ? element
          : null;
    if (target != null) return target;
  }
  return null;
}

export function dialogFocusTarget(dialog: SNElement): SNElement | null {
  const delegate = autofocusDelegate(dialog);
  if (delegate != null) return delegate;
  for (const element of descendants(dialog)) {
    const target =
      element.shadow?.delegatesFocus === true
        ? focusDelegate(element)
        : isFocusable(element)
          ? element
          : null;
    if (target != null) return target;
  }
  return null;
}

export function setTopLayer(
  entries: Array<{ element: SNElement; isModal: boolean; isPopover: boolean }>,
): void {
  const next = entries.map(({ element }) => element);
  const changed = new Set([...dialogs.layer, ...next]);
  for (const element of changed) {
    const entry = entries.find((item) => item.element === element);
    const state =
      (entry?.isModal === true ? MODAL_STATE : 0) |
      (entry?.isPopover === true ? POPOVER_OPEN_STATE : 0);
    if (element.layerState === state) continue;
    element.layerState = state;
    emitState(element);
  }
  dialogs.layer = next;
  bridge.emit(
    OP.setTopLayer,
    bridge.string(next.map((element) => element.nodeId).join(" ")),
  );
}

export function composedParentElement(node: SNNode): SNElement | null {
  let current = composedParent(node);
  while (current != null && !(current instanceof SNElement))
    current = composedParent(current);
  return current;
}

export function isComposedInclusiveAncestor(
  ancestor: SNElement | null,
  node: SNNode | null,
): boolean {
  return ancestor != null && node != null && isShadowIncluding(ancestor, node);
}

export function elementInScope(
  element: SNElement,
  id: string,
): SNElement | null {
  const root = rootOf(element);
  const scope = root instanceof SNDocument ? html : root;
  if (!(scope instanceof SNElement || scope instanceof SNFragment)) return null;
  if (scope instanceof SNElement && scope.attributes.get("id") === id)
    return scope;
  for (const candidate of descendants(scope))
    if (candidate.attributes.get("id") === id) return candidate;
  return null;
}

function focusElement(
  next: SNElement | null,
  isFromHost: boolean,
  isKeyboard = false,
  isForced = false,
): void {
  if (next != null && !isForced && !isFocusable(next)) return;
  if (next === focus.element) return;
  const previous = focus.element;
  const host = nativeHost();
  if (previous != null) {
    if (bubble.id === previous.nodeId) hideBubble();
    commitChange(previous);
    focus.element = null;
    setFocusState(previous, 0);
    hostFocus(previous, 0);
    if (!isFromHost && previous.isTextControl && next?.isTextControl !== true)
      host?.blur?.(previous.nodeId);
    fire(previous, "blur", { relatedTarget: next });
    fire(previous, "focusout", { bubbles: true, relatedTarget: next });
  }
  if (next == null || focus.element != null) return;
  focus.element = next;
  focus.isEdited = false;
  if (isKeyboard) focus.isPointer = false;
  setFocusState(
    next,
    FOCUS | (!focus.isPointer || next.isTextControl ? FOCUS_VISIBLE : 0),
  );
  hostFocus(next, FOCUS);
  if (!isFromHost && next.isTextControl) host?.focus?.(next.nodeId);
  fire(next, "focus", { relatedTarget: previous });
  fire(next, "focusin", { bubbles: true, relatedTarget: previous });
}

function isLabelable(element: SNElement): boolean {
  if (element.tag === "input") return element.type !== "hidden";
  return LABELABLE.has(element.tag) || element.association != null;
}

function labeledControl(label: SNElement): SNElement | null {
  const target = label.attributes.get("for");
  if (target != null) {
    const found = byId(target);
    return found != null && isLabelable(found) ? found : null;
  }
  for (const element of descendants(label))
    if (isLabelable(element)) return element;
  return null;
}

function hasActivation(element: SNElement): boolean {
  switch (element.tag) {
    case "input": {
      return (
        ["checkbox", "radio", "submit", "reset", "image", "file"].includes(
          element.type,
        ) || isPickerType(element.type)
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

function groupRoot(radio: SNElement): SNNode {
  let current: SNNode = radio.form ?? radio;
  while (current.parent != null) current = current.parent;
  return radio.form ?? current;
}

function radioGroup(radio: SNElement): Array<SNElement> {
  const name = radio.attributes.get("name");
  if (name == null || name === "") return [radio];
  const form = radio.form;
  const root = groupRoot(radio);
  if (!(root instanceof SNElement || root instanceof SNFragment))
    return [radio];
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
    (element) => element.form === form && isSubmitButton(element),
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
    composed: submitter != null,
    submitter,
  });
  if (!event.defaultPrevented) formSubmitted(form, submitter);
}

function reset(form: SNElement): void {
  if (fire(form, "reset", { bubbles: true, cancelable: true }).defaultPrevented)
    return;
  for (const element of descendants(html)) {
    if (formOwner(element) !== form) continue;
    if (element.association != null) {
      custom.hooks?.formReset(element);
      continue;
    }
    if (element.tag === "output") {
      const text = element.defaultValue;
      element.isValueDirty = false;
      element.textContent = text;
    } else if (element.tag === "input" || element.tag === "textarea") {
      cleanControl(element);
      if (element.type === "file") element.value = "";
    }
    element.isUserEdited = false;
    element.hasUserValidity = false;
  }
  markValidity();
}

type Toggle = { isChanged: boolean; restore: () => void };

function toggle(activator: SNElement | null): Toggle | null {
  if (activator?.tag !== "input") return null;
  if (activator.type === "checkbox") {
    const wasChecked = activator.checkedness;
    const wasIndeterminate = activator.isIndeterminate;
    activator.isIndeterminate = false;
    activator.checked = !wasChecked;
    return {
      isChanged: true,
      restore: () => {
        activator.checked = wasChecked;
        activator.indeterminate = wasIndeterminate;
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

function activateAfterClick(
  activator: SNElement,
  target: SNElement,
  event: MouseEvent,
): void {
  if (activator.tag === "a") {
    followLink(activator);
    return;
  }
  if (activator.tag === "summary") {
    detailsOf(activator)?.toggleAttribute("open");
    return;
  }
  if (activator.tag === "label") {
    const control = labeledControl(activator);
    if (control == null || isInside(control, target)) return;
    focusElement(control, false);
    click(control, event.isTrusted);
    return;
  }
  if (
    activator.tag === "input" &&
    (activator.type === "file" || isPickerType(activator.type))
  ) {
    showNativePicker(activator);
    return;
  }
  if (isImageButton(activator)) {
    const rect = event.isTrusted ? activator.getBoundingClientRect() : null;
    activator.selectedCoordinate = {
      x: rect == null ? 0 : Math.max(0, Math.trunc(event.clientX - rect.left)),
      y: rect == null ? 0 : Math.max(0, Math.trunc(event.clientY - rect.top)),
    };
  }
  if (dialogs.hooks?.didInvoke(activator) !== true) activateForm(activator);
}

function activateForm(activator: SNElement): void {
  const form = activator.form;
  if (form == null || isDisabledFormControl(activator)) return;
  if (activator.type === "submit" || activator.type === "image")
    submit(form, activator);
  else if (activator.type === "reset") reset(form);
}

function click(
  target: SNElement,
  isTrusted = true,
  at: FireInit = {},
): Event | null {
  if (isDisabledFormControl(target)) return null;
  const activator = closest(target, hasActivation);
  const toggled = toggle(activator);
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    composed: true,
    detail: 1,
    ...at,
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
    activateAfterClick(activator, target, event);
  }
  return event;
}

function isDisabledFormControl(element: SNElement): boolean {
  return (
    (CLICK_CONTROLS.has(element.tag) || element.association != null) &&
    isDisabledControl(element)
  );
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

const RANGE_THUMB = 16;

const slide: {
  element: SNElement | null;
  origin: Point;
  isHorizontal: boolean | null;
  initial: string;
} = { element: null, origin: { x: 0, y: 0 }, isHorizontal: null, initial: "" };

function isRange(element: SNElement): boolean {
  return (
    element.tag === "input" && element.type === "range" && !element.disabled
  );
}

function pixelsOf(element: SNElement, property: string): number {
  const value = Number(computedOf(element, property).replace("px", ""));
  return Number.isFinite(value) ? value : 0;
}

function setRangeFromPoint(element: SNElement, point: Point): void {
  const rect = element.getBoundingClientRect();
  const start = borderOf(element, "left") + pixelsOf(element, "padding-left");
  const end = borderOf(element, "right") + pixelsOf(element, "padding-right");
  const travel = rect.width - start - end - RANGE_THUMB;
  const position = Math.max(
    0,
    Math.min(travel, point.x - rect.x - start - RANGE_THUMB / 2),
  );
  const ratio = travel > 0 ? position / travel : 0;
  const isRtl = computedOf(element, "direction") === "rtl";
  const fraction = isRtl ? 1 - ratio : ratio;
  const { min, max } = stepRange("range", element.attributes, null);
  const value = sanitizeValue(
    "range",
    String(min + fraction * (max - min)),
    element.attributes,
  );
  if (value === element.value) return;
  element.value = value;
  element.isUserEdited = true;
  fire(element, "input", { bubbles: true });
}

function slideRange(
  target: SNElement,
  type: string,
  point: Point,
  isPrevented: boolean,
): void {
  if (type === "pointerdown") {
    slide.element = !isPrevented && isRange(target) ? target : null;
    if (slide.element == null) return;
    slide.origin = point;
    slide.isHorizontal = null;
    slide.initial = target.value;
    setRangeFromPoint(target, point);
    return;
  }
  const { element } = slide;
  if (element == null) return;
  if (type === "pointermove") {
    slide.isHorizontal ??=
      Math.abs(point.x - slide.origin.x) >= Math.abs(point.y - slide.origin.y);
    if (!isPrevented && slide.isHorizontal) setRangeFromPoint(element, point);
    return;
  }
  slide.element = null;
  if (element.value !== slide.initial) fireChange(element);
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
  slideRange(captured, type, point, touch.defaultPrevented);
  if (type === "pointerdown") dialogs.hooks?.pointerDown(captured, point);
  else if (type === "pointerup") dialogs.hooks?.pointerUp(target, point);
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
  hit: SNElement,
  type: string,
  point?: Point,
): Event | null {
  const target = dialogs.hooks?.retarget(hit) ?? hit;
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
  if (mousedown != null && !mousedown.defaultPrevented) moveFocus(target);
  if (!isMouseSuppressed)
    fire(target, "mouseup", { ...at, bubbles: true, cancelable: true });
  return click(target, true, at);
}

function clickFocusTarget(target: SNElement): SNElement | null {
  let current: SNNode | null = target;
  while (current != null) {
    if (current instanceof SNElement) {
      if (current.shadow?.delegatesFocus === true)
        return focus.element != null &&
          isShadowIncluding(current, focus.element)
          ? focus.element
          : focusDelegate(current);
      if (isFocusable(current)) return current;
    }
    current = flatParent(current);
  }
  return null;
}

function moveFocus(target: SNElement): void {
  focus.isPointer = true;
  const focusable = clickFocusTarget(target);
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
    click(button, true, { detail: 0 });
    return;
  }
  const fields = [...descendants(html)].filter(
    (element) =>
      element.form === form &&
      element.tag === "input" &&
      TEXT_ENTRY.has(element.type),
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
  if (hasLiveValue(element)) setLiveValue(element, value);
  else writeAttribute(element, "value", value, false);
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

const RANGE_KEYS = new Map<string, number>([
  ["PageUp", 33],
  ["PageDown", 34],
  ["End", 35],
  ["Home", 36],
  ["ArrowLeft", 37],
  ["ArrowUp", 38],
  ["ArrowRight", 39],
  ["ArrowDown", 40],
]);

function rangeKeyTarget(element: SNElement, key: string): number {
  const range = stepRange("range", element.attributes, null);
  const { min, max } = range;
  if (key === "Home") return min;
  if (key === "End") return max;
  const step = range.step ?? (max - min) / 100;
  const page = Math.max((max - min) / 10, step);
  const forward = computedOf(element, "direction") === "rtl" ? -1 : 1;
  const deltas: Record<string, number> = {
    ArrowUp: step,
    ArrowDown: -step,
    ArrowRight: step * forward,
    ArrowLeft: -step * forward,
    PageUp: page,
    PageDown: -page,
  };
  return Number(element.value) + (deltas[key] ?? 0);
}

function didRangeKey(
  element: SNElement,
  key: string,
  isDown: boolean,
  isShift: boolean,
  isRepeat: boolean,
): boolean {
  const init = {
    bubbles: true,
    cancelable: true,
    key,
    code: key,
    keyCode: RANGE_KEYS.get(key) ?? 0,
    shiftKey: isShift,
    repeat: isRepeat,
  };
  if (!isDown) {
    fire(element, "keyup", init);
    return true;
  }
  if (fire(element, "keydown", init).defaultPrevented) return true;
  const value = sanitizeValue(
    "range",
    String(rangeKeyTarget(element, key)),
    element.attributes,
  );
  if (value !== element.value) setControlValue(element, value);
  return true;
}

const HARDWARE_KEYS: Record<string, { code: string; keyCode: number }> = {
  Tab: { code: "Tab", keyCode: 9 },
  Enter: { code: "Enter", keyCode: 13 },
  " ": { code: "Space", keyCode: 32 },
};

export function shouldInsertKey(id: number, key: string): boolean {
  const element = bridge.element(id);
  if (element == null) return true;
  const init = { bubbles: true, cancelable: true, key, ...HARDWARE_KEYS[key] };
  const down = fire(element, "keydown", init);
  let isDefault = !down.defaultPrevented;
  if (isDefault && key === "Escape" && didRequestClose()) isDefault = false;
  if (isDefault && key === "Enter") {
    const press = fire(element, "keypress", { ...init, charCode: 13 });
    isDefault = !press.defaultPrevented;
  }
  if (isDefault && key === "Enter" && element.tag === "input") {
    isDefault = false;
    if (TEXT_ENTRY.has(element.type)) {
      commitChange(element);
      implicitSubmit(element);
    }
  }
  fire(element, "keyup", init);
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
    bridge.emit(OP.remove, child.nodeId);
    styleChanged(child);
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
  scroller.scrollTo(x + dx * width, y + dy * height);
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
    !(
      element.isTextControl ||
      element.type === "range" ||
      isTemporal(element.type)
    )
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
      return down.defaultPrevented || didRequestClose();
    },
  };

const BUTTON_INPUTS = new Set([
  "button",
  "submit",
  "reset",
  "image",
  "color",
  "file",
]);

const keyboard: { spaced: SNElement | null } = { spaced: null };

function keyRole(element: SNElement): string | null {
  if (element.disabled) return null;
  switch (element.tag) {
    case "button": {
      return "button";
    }
    case "summary": {
      return detailsOf(element) == null ? null : "button";
    }
    case "a":
    case "area": {
      return element.attributes.has("href") ? "link" : null;
    }
    case "input": {
      if (BUTTON_INPUTS.has(element.type)) return "button";
      return element.type === "checkbox" || element.type === "radio"
        ? element.type
        : "input";
    }
    default: {
      return null;
    }
  }
}

function didMoveTabFocus(isBackward: boolean): boolean {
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

function scrollByPage(from: SNElement, direction: number): void {
  for (const [scroller, port] of scrollports(from)) {
    const top = scroller.scrollTop;
    const limit = scroller.scrollHeight - port.height;
    if (direction > 0 ? top >= limit : top <= 0) continue;
    scroller.scrollTo(
      scroller.scrollLeft,
      top +
        direction *
          Math.max(1, Math.floor(port.height * 0.875), port.height - 40),
    );
    return;
  }
}

function releaseKey(
  target: SNElement,
  key: string,
  init: FireInit,
  role: string | null,
): void {
  const pressed = keyboard.spaced;
  if (key === " ") keyboard.spaced = null;
  const up = fire(target, "keyup", init);
  if (pressed !== target || up.defaultPrevented) return;
  if (role !== "radio" || !target.checked) click(target, true, { detail: 0 });
}

function pressKey(
  target: SNElement,
  key: string,
  init: FireInit,
  role: string | null,
): void {
  const isActivator = role != null && role !== "link" && role !== "input";
  if (key === " " && isActivator) keyboard.spaced = target;
  const press = fire(target, "keypress", {
    ...init,
    charCode: init.keyCode ?? 0,
  });
  if (press.defaultPrevented) return;
  if (key === " ") {
    if (!isActivator) scrollByPage(target, init.shiftKey === true ? -1 : 1);
  } else if (role === "button") {
    click(target, true, { detail: 0 });
  } else if (role != null && role !== "link") {
    implicitSubmit(target);
  }
}

export function didHostKey(
  key: string,
  isDown: boolean,
  isShift = false,
  isRepeat = false,
): boolean {
  const focused = focus.element;
  if (focused != null && RANGE_KEYS.has(key) && isRange(focused))
    return didRangeKey(focused, key, isDown, isShift, isRepeat);
  const codes = HARDWARE_KEYS[key];
  if (codes == null) return false;
  const target = focus.element ?? body;
  if (key !== "Tab" && (target.isTextControl || target.tag === "select"))
    return false;
  const init = {
    bubbles: true,
    cancelable: true,
    key,
    ...codes,
    shiftKey: isShift,
    repeat: isRepeat,
  };
  const role = keyRole(target);
  if (!isDown) {
    releaseKey(target, key, init, role);
    return true;
  }
  const down = fire(target, "keydown", init);
  if (down.defaultPrevented) return true;
  if (key === "Tab") return didMoveTabFocus(isShift);
  if (key === "Enter" && role === "link") click(target, true, { detail: 0 });
  else pressKey(target, key, init, role);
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
    if (isCustomProperty(element, name, value)) {
      Reflect.set(element, name, value);
      return;
    }
    const text = attributeText(name, value);
    if (!isPropertyBacked(element, name)) {
      writeAttribute(element, name, text);
      return;
    }
    if (element.tag !== "textarea") writeAttribute(element, name, text, false);
    if (name === "checked" && element.isCheckedDirty)
      setCheckedness(element, text != null);
    else if (
      name === "value" &&
      (element.isValueDirty || element.tag === "textarea") &&
      hasLiveValue(element)
    )
      setLiveValue(element, text ?? "");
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
  embed({ parent }) {
    if (parent instanceof SNElement || parent instanceof SNFragment)
      return { container: parent };
    throw new TypeError("content can only mount into Svelte Native nodes");
  },
});
