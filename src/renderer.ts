import "./host.ts";
import type { Component } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { createRenderer } from "svelte/renderer";
import type { AnimationOptions } from "./elements.ts";
import type {
  Attributes,
  State as ClassState,
  Resolution,
} from "./tailwind/runtime.ts";
import type { HostEnvironment } from "./web/environment.ts";
import { afterMount } from "./after-mount.svelte.ts";
import {
  checkAttribute,
  checkElement,
  checkFont,
  checkValue,
  isMarkup,
  isNative,
  warnOnce,
} from "./dev.ts";
import handleGaps from "./handle-gaps.json";
import { bindings, sharedBindings } from "./known.ts";
import { textContainers } from "./markup.ts";
import { links } from "./native.ts";
import { opcodes, protocol, version, wireName } from "./protocol.ts";
import { SOURCE as sourceAttribute } from "./tailwind/lowered.ts";
import { hasNativeStyle } from "./tailwind/native-style.ts";
import {
  attributesOf,
  classSignature,
  hasContextRules,
  inlineToken,
  resolveWith,
} from "./tailwind/runtime.ts";
import { FileListShim, FileShim } from "./web/blob.ts";
import { environment, observeEnvironment } from "./web/environment.ts";
import { ErrorEventShim, reportRejection } from "./web/errors.ts";
import {
  CustomEventShim,
  DataTransferShim,
  DOMExceptionShim,
  DragEventShim,
  EventShim,
  EventTargetShim,
  FocusEventShim,
  GestureEventShim,
  InputEventShim,
  isImmediatelyStopped,
  KeyboardEventShim,
  PointerEventShim,
  report,
  setEventPath,
  SubmitEventShim,
  ToggleEventShim,
  trust,
} from "./web/events.ts";
import { formEntries } from "./web/form.ts";

export { move } from "./move.ts";
export { protocol } from "./protocol.ts";
export {
  registerClasses,
  registerInlineStyles,
  registerStyles,
} from "./tailwind/runtime.ts";

type Handler = (payload: unknown) => unknown;
type Listener = {
  type: string;
  handler: Handler;
  capture: boolean;
  once: boolean;
  binding: boolean;
};
type ListenOptions = { capture?: boolean; once?: boolean; binding?: boolean };
type Container = { first: ChildNode | null; last: ChildNode | null };
type Linked = {
  parent: ParentNode | null;
  prev: ChildNode | null;
  next: ChildNode | null;
  state: NodeState;
};
type FragmentNode = Container & {
  kind: "fragment";
  nodeId: number;
  state: NodeState;
};
type Classes = {
  value: string | null;
  style: string | null;
  token: string | null;
  tokens: string;
  derived: Attributes;
  reactive: boolean;
  contextual: boolean;
  signature: string;
};
type TextNode = Linked & {
  kind: "text" | "comment";
  nodeId: number;
  data: string;
};
type ParentNode = FragmentNode | ElementNode;
type ChildNode = ElementNode | TextNode;

const State = { Local: 0, Pending: 1, Native: 2 } as const;
type NodeState = (typeof State)[keyof typeof State];

const objectHandlers = new WeakMap<object, Handler>();

function handlerOf(listener: unknown): Handler | null {
  if (typeof listener === "function") return listener as Handler;
  if (typeof listener !== "object" || listener == null) return null;
  let handler = objectHandlers.get(listener);
  if (handler == null) {
    handler = (event) =>
      (Reflect.get(listener, "handleEvent") as Handler).call(listener, event);
    objectHandlers.set(listener, handler);
  }
  return handler;
}

declare const __SVELTENATIVE_DEV__: boolean | undefined;

const isDevelopment =
  typeof __SVELTENATIVE_DEV__ !== "undefined" && __SVELTENATIVE_DEV__;

export const stats = {
  live: 0,
  commits: 0,
  ops: 0,
  bytes: 0,
  serializeMs: 0,
  nativeMs: 0,
  lastCommitEnd: 0,
  classResolves: 0,
};

const batch: Array<unknown> = [];
const pending: Array<ChildNode> = [];
const changedAttributes = new Map<ElementNode, Set<string>>();
const changedTexts = new Set<TextNode>();
const contextualElements = {
  live: new Map<number, WeakRef<ElementNode>>(),
  dirty: false,
};
const names = new Map<string, number>();
const mounted = new Map<number, Mounted>();
const hydrations: Array<{ mountId: number; entry: Mounted }> = [];
const elements = new Map<number, WeakRef<ElementNode>>();
const finalizer = new FinalizationRegistry<number>((id) => {
  elements.delete(id);
  stats.live--;
});
const scheduler = { nextId: 1, nextCompletion: 1, isScheduled: false };
const invocations: Array<
  [element: ElementNode, method: string, options: Record<string, unknown>]
> = [];
const completions = new Map<number, () => void>();
const tracked = new WeakSet<ElementNode>();
const focusDelegation = { count: 0 };
const outros = new Map<
  number,
  { element: ElementNode; handlers: Array<Handler> }
>();

const controlledNames = new Set([
  "value",
  "checked",
  ...Object.keys(sharedBindings),
  ...Object.values(bindings).flatMap((attributes) => Object.keys(attributes)),
]);

const wireForm = Symbol.for("sveltenative.wire");

function isWired(value: object): boolean {
  return typeof Reflect.get(value, wireForm) === "function";
}

function wiredForm(value: object): unknown {
  const form = Reflect.get(value, wireForm) as () => unknown;
  return form.call(value);
}

function wire(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Map) return Object.fromEntries(value);
  if (value instanceof Set) return [...value];
  if (typeof value === "object" && value != null && isWired(value))
    return wiredForm(value);
  return value;
}

const maximumDepth = 512;

function requiresWire(value: unknown, depth: number): boolean {
  if (typeof value === "bigint") return true;
  if (typeof value !== "object" || value == null) return false;
  if (depth > maximumDepth)
    throw new RangeError(`nested more than ${maximumDepth} levels deep`);
  if (
    value instanceof Map ||
    value instanceof Set ||
    isWired(value) ||
    typeof Reflect.get(value, "toJSON") === "function"
  )
    return true;
  const items = Array.isArray(value) ? value : Object.values(value);
  return items.some((item) => requiresWire(item, depth + 1));
}

const feedbackNames: ReadonlySet<string> = new Set(["pressed", "hovered"]);

function wireKeys(value: unknown): unknown {
  return value != null && typeof value === "object"
    ? Object.fromEntries(
        Object.entries(value).map(([key, item]) => [wireName(key), item]),
      )
    : value;
}

function sendable(element: ElementNode, name: string, given: unknown): unknown {
  const value = feedbackNames.has(name) ? wireKeys(given) : given;
  if (typeof value !== "object" && typeof value !== "bigint") return value;
  try {
    if (!requiresWire(value, 1)) return value;
    const json = JSON.stringify(value, wire) as string | undefined;
    if (json === undefined) return undefined;
    const plain: unknown = JSON.parse(json);
    requiresWire(plain, 1);
    return plain;
  } catch {
    if (isDevelopment)
      warnOnce(
        `<${element.tag}> ${name} unsendable`,
        `<${element.tag}> ${name} isn't sent to the app, so the element renders without it. The value refers to itself, nests arrays or objects more than ${maximumDepth} levels deep, or can't be converted to JSON. Pass a plain value instead.`,
        {
          element: element.tag,
          attribute: name,
          location: locationOf(element),
        },
      );
    return undefined;
  }
}

function schedule(): void {
  if (scheduler.isScheduled) return;
  scheduler.isScheduled = true;
  queueMicrotask(commit);
}

function send(...tokens: Array<unknown>): void {
  for (const token of tokens) batch.push(token);
  stats.ops++;
  schedule();
}

function nameRef(name: string): number {
  let ref = names.get(name);
  if (ref == null) {
    ref = names.size;
    names.set(name, ref);
    send(opcodes.name, name);
  }
  return ref;
}

function attributeRef(name: string): number {
  return nameRef(wireName(name));
}

function isMaterial(node: ChildNode): boolean {
  if (node.kind === "element") return true;
  if (node.kind !== "text" || node.data === "") return false;
  if (node.data.trim() !== "") return true;
  const parent = node.parent;
  return parent?.kind === "element" && textContainers.has(parent.localName);
}

function anchorId(node: ChildNode): number {
  let next = node.next;
  while (next != null && next.state !== State.Native) next = next.next;
  return next?.nodeId ?? 0;
}

const noAttributes: Attributes = {};

function isSent(value: unknown): boolean {
  return value !== undefined && typeof value !== "function";
}

const iconAttribute: ReadonlySet<string> = new Set(["icon"]);
const iconKeys: Readonly<Record<string, ReadonlySet<string>>> = {
  option: iconAttribute,
  "sn-empty": iconAttribute,
  "sn-icon": new Set(["name", "ios", "android", "web"]),
  "sn-label": iconAttribute,
  "sn-menu": iconAttribute,
  "sn-tab": iconAttribute,
};
const noIconKeys: ReadonlySet<string> = new Set();
const iconFields: ReadonlySet<string> = new Set([
  "ios:popover-tip",
  "suggestedtokens",
  "tip",
  "tokens",
]);

type IconValues = { name: string | undefined; vector: string | undefined };

function iconValues(element: ElementNode): IconValues {
  const platform = globalThis.__sveltenativeIconPlatform ?? "ios";
  const key =
    element.localName === "sn-icon"
      ? (effective(element, platform) ?? effective(element, "name"))
      : effective(element, "icon");
  return iconEntry(element, key);
}

function iconTable(
  element: ElementNode,
): Record<string, IconValues> | undefined {
  const attributes = element.attrs;
  if (attributes == null) return undefined;
  const entries: Array<[string, IconValues]> = [];
  for (const field of iconFields) {
    const value = attributes[field];
    const items: Array<unknown> = Array.isArray(value) ? value : [value];
    for (const item of items) {
      const key = fieldOf(item, "icon");
      if (typeof key !== "string") continue;
      entries.push([key, iconEntry(element, key)]);
    }
  }
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

function iconEntry(element: ElementNode, key: unknown): IconValues {
  if (typeof key !== "string") return { name: undefined, vector: undefined };
  const platform = globalThis.__sveltenativeIconPlatform ?? "ios";
  const icons = globalThis.__sveltenativeIcons;
  const entry =
    icons != null && Object.hasOwn(icons, key) ? icons[key] : undefined;
  if (entry == null && platform === "ios" && key.startsWith("sf:"))
    return { name: key.slice(3), vector: undefined };
  if (entry == null) {
    if (isDevelopment)
      console.warn(
        `${element.localName}: "${key}" isn't in the icon table. Add it to \`icons.include\` in the Vite plugin when it's computed at run time.`,
      );
    return { name: undefined, vector: undefined };
  }
  return "name" in entry
    ? { name: entry.name, vector: undefined }
    : { name: undefined, vector: entry.vector };
}

function encodeIconValues(
  node: ElementNode,
  record: Array<unknown>,
  count: number,
): void {
  const icon = iconValues(node);
  for (const [name, value] of Object.entries(icon)) {
    if (value == null) continue;
    record.push(nameRef(name), value);
    (record[count] as number)++;
  }
}

function encodeAttributes(node: ElementNode, record: Array<unknown>): void {
  const count = record.length;
  record.push(0);
  const attributes = node.attrs ?? noAttributes;
  const keys = iconKeys[node.localName] ?? noIconKeys;
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === "function" || keys.has(name)) continue;
    record.push(attributeRef(name), sendable(node, name, value) ?? null);
    (record[count] as number)++;
  }
  if (keys.size > 0) encodeIconValues(node, record, count);
  const table = iconTable(node);
  if (table !== undefined) {
    record.push(nameRef("icons"), table);
    (record[count] as number)++;
  }
  const derived = node.classes?.derived ?? noAttributes;
  const declared = node.declared ?? [];
  for (const name of declared) {
    if (hasOwnAttribute(node, name) || isSent(derived[name])) continue;
    record.push(attributeRef(name), null);
    (record[count] as number)++;
  }
  node.declared = null;
  for (const [name, value] of Object.entries(derived)) {
    if (!isSent(value) || hasOwnAttribute(node, name)) continue;
    record.push(attributeRef(name), value);
    (record[count] as number)++;
  }
  if (!isDevelopment) return;
  checkElement(node.tag, locationOf(node));
  checkFonts(node);
}

function locationOf(element: ElementNode): string | undefined {
  const location = element.attrs?.["data-loc"];
  return typeof location === "string" ? location : undefined;
}

function isNamedDrawing(element: ElementNode): boolean {
  if (
    effective(element, "aria-label") != null ||
    effective(element, "aria-labelledby") != null
  )
    return true;
  for (let child = element.first; child != null; child = child.next) {
    if (child.kind === "element" && child.localName === "title") return true;
  }
  return false;
}

const interactiveEvents = new Set([
  "click",
  "pointerdown",
  "pointerup",
  "keydown",
  "keyup",
]);
const interactiveRoles = new Set([
  "link",
  "button",
  "checkbox",
  "searchbox",
  "slider",
  "switch",
]);

function isInteractiveDrawing(element: ElementNode): boolean {
  const listeners = element.listeners ?? [];
  for (const listener of listeners)
    if (interactiveEvents.has(listener.type)) return true;
  for (let child = element.first; child != null; child = child.next)
    if (child.kind === "element" && child.localName === "sn-actions")
      return true;
  const role = effective(element, "role");
  return typeof role === "string" && interactiveRoles.has(role);
}

function checkDrawing(element: ElementNode): void {
  if (element.localName !== "svg" || isNamedDrawing(element)) return;
  const isInteractive = isInteractiveDrawing(element);
  if (!isInteractive && effective(element, "role") !== "img") return;
  const location = locationOf(element);
  if (location == null || location.includes("node_modules")) return;
  warnOnce(
    `<${element.localName}> ${isInteractive ? "interactive" : "role img"} without a name at ${location}`,
    isInteractive
      ? `<${element.localName}> handles user input but has no name, so VoiceOver announces it without saying what it does. Add an aria-label, an aria-labelledby, or a <title> child.`
      : `<${element.localName}> has role="img" but no name, so VoiceOver skips it. Add an aria-label, an aria-labelledby, or a <title> child so it reads as an image, or remove role="img" if the drawing is decorative.`,
    {
      element: element.localName,
      attribute: isInteractive ? "aria-label" : "role",
      location,
    },
  );
}

function checkFonts(element: ElementNode): void {
  checkFont(
    element.tag,
    effective(element, "font"),
    effective(element, "size"),
    effective(element, "fontname"),
    locationOf(element),
  );
}

function encode(
  node: ChildNode,
  record: Array<unknown>,
  encoded: Array<ChildNode>,
): void {
  encoded.push(node);
  if (node.kind !== "element") {
    record.push(-node.nodeId, node.data);
    return;
  }
  if (isDevelopment) checkDrawing(node);
  record.push(node.nodeId, nameRef(node.localName));
  encodeAttributes(node, record);
  const childCount = record.length;
  record.push(0);
  for (let child = node.first; child != null; child = child.next) {
    if (!isMaterial(child)) continue;
    encode(child, record, encoded);
    (record[childCount] as number)++;
  }
}

function hasOwnAttribute(element: ElementNode, name: string): boolean {
  return element.attrs != null && Object.hasOwn(element.attrs, name);
}

function derivedAttribute(element: ElementNode, name: string): unknown {
  const derived = element.classes?.derived;
  return derived != null && Object.hasOwn(derived, name)
    ? derived[name]
    : undefined;
}

function effective(element: ElementNode, name: string): unknown {
  return hasOwnAttribute(element, name)
    ? element.attrs?.[name]
    : derivedAttribute(element, name);
}

function sendAttribute(
  element: ElementNode,
  name: string,
  value: unknown,
): void {
  const sent = sendable(element, name, value);
  const ref = attributeRef(name);
  if (!isSent(sent)) {
    send(opcodes.unattr, element.nodeId, ref);
  } else {
    send(opcodes.attr, element.nodeId, ref, sent);
  }
}

function hasIconKey(keys: ReadonlySet<string>, changed: Set<string>): boolean {
  for (const key of changed) if (keys.has(key)) return true;
  return false;
}

function flushAttributes(): void {
  for (const [element, changed] of changedAttributes) {
    if (element.state !== State.Native) continue;
    const keys = iconKeys[element.localName] ?? noIconKeys;
    if (hasIconKey(keys, changed)) {
      const icon = iconValues(element);
      sendAttribute(element, "name", icon.name);
      sendAttribute(element, "vector", icon.vector);
    }
    let hasIconField = false;
    for (const name of changed) {
      hasIconField ||= iconFields.has(name);
      if (keys.has(name)) continue;
      sendAttribute(element, name, effective(element, name));
    }
    if (hasIconField) sendAttribute(element, "icons", iconTable(element));
    if (isDevelopment && (changed.has("font") || changed.has("size")))
      checkFonts(element);
  }
  changedAttributes.clear();
}

function flushTexts(): void {
  for (const node of changedTexts) {
    if (node.state === State.Native) send(opcodes.text, node.nodeId, node.data);
  }
  changedTexts.clear();
}

function hasSameAnchor(previous: ChildNode | null, node: ChildNode): boolean {
  let next = previous?.next;
  while (next != null && next !== node && next.state !== State.Native)
    next = next.next;
  return next === node;
}

function flushInserts(inserted: Array<ChildNode>): void {
  let previous: ChildNode | null = null;
  let anchor = 0;
  for (const node of pending) {
    if (node.state !== State.Pending || node.parent?.state !== State.Native) {
      continue;
    }
    if (!hasSameAnchor(previous, node)) anchor = anchorId(node);
    previous = node;
    if (!isMaterial(node)) {
      node.state = State.Local;
      continue;
    }
    const record: Array<unknown> = [];
    const encoded: Array<ChildNode> = [];
    encode(node, record, encoded);
    for (const child of encoded) child.state = State.Native;
    for (const child of encoded) inserted.push(child);
    send(opcodes.insert, node.parent.nodeId, anchor);
    for (const token of record) batch.push(token);
  }
}

function flushInvocations(): void {
  for (const [element, method, options] of invocations) {
    if (method === "settled" || element.state === State.Native)
      __nativeInvoke(element.nodeId, method, JSON.stringify(options));
    else if (method === "track") tracked.delete(element);
  }
  invocations.length = 0;
}

function forgetNames(count: number): void {
  for (const [name, ref] of names) if (ref >= count) names.delete(name);
}

function flushAdoptions(
  inserted: Array<ChildNode>,
  adopted: typeof hydrations,
): void {
  for (const hydration of hydrations.splice(0)) {
    const { mountId, entry } = hydration;
    if (mounted.get(mountId) !== entry) continue;
    const { target } = entry;
    target.state = State.Native;
    adopted.push(hydration);
    send(opcodes.root, target.nodeId, protocol, mountId);
    for (let child = target.first; child != null; child = child.next) {
      if (!isMaterial(child)) continue;
      const record: Array<unknown> = [];
      const encoded: Array<ChildNode> = [];
      encode(child, record, encoded);
      for (const node of encoded) {
        node.state = State.Native;
        inserted.push(node);
      }
      send(opcodes.adopt, target.nodeId, 0);
      for (const token of record) batch.push(token);
    }
  }
}

function serializeBatch(): string | null {
  const nameCount = names.size;
  const inserted: Array<ChildNode> = [];
  const adopted: typeof hydrations = [];
  try {
    if (contextualElements.dirty) reapplyContextual();
    flushAdoptions(inserted, adopted);
    flushAttributes();
    flushTexts();
    flushInserts(inserted);
    return batch.length === 0 ? null : JSON.stringify(batch);
  } catch (error) {
    forgetNames(nameCount);
    for (const node of inserted) node.state = State.Local;
    for (const hydration of adopted) {
      hydration.entry.target.state = State.Local;
      hydrations.push(hydration);
    }
    changedAttributes.clear();
    changedTexts.clear();
    report(error);
    return null;
  } finally {
    for (const node of pending)
      if (node.state === State.Pending) node.state = State.Local;
    pending.length = 0;
    batch.length = 0;
  }
}

function commit(animation?: AnimationOptions, oncomplete?: () => void): void {
  scheduler.isScheduled = false;
  const start = __nativeNow();
  const json = serializeBatch();
  if (json == null) {
    flushInvocations();
    if (oncomplete != null) queueMicrotask(() => run([oncomplete], undefined));
    return;
  }
  const serialized = __nativeNow();
  if (animation === undefined) __nativeCommit(json);
  else if (oncomplete == null) __nativeCommit(json, JSON.stringify(animation));
  else {
    completions.set(scheduler.nextCompletion, oncomplete);
    __nativeCommit(json, JSON.stringify(animation), scheduler.nextCompletion++);
  }
  stats.lastCommitEnd = __nativeNow();
  stats.commits++;
  stats.bytes += json.length;
  stats.serializeMs += serialized - start;
  stats.nativeMs += stats.lastCommitEnd - serialized;
  flushInvocations();
}

function invoke(
  element: ElementNode | null,
  method: string,
  options: Record<string, unknown> = {},
): void {
  if (element == null) return;
  invocations.push([element, method, options]);
  schedule();
}

function isElement(node: unknown): node is ElementNode {
  return node instanceof ElementNode;
}

function index(element: ElementNode): void {
  if (elements.get(element.nodeId)?.deref() !== element)
    elements.set(element.nodeId, new WeakRef(element));
}

const animating = { isApplying: false, later: [] as Array<() => void> };

export function withAnimation<T>(
  fn: () => T,
  animation: AnimationOptions = true,
  oncomplete?: () => void,
): T | undefined {
  if (animating.isApplying) {
    animating.later.push(() => withAnimation(fn, animation, oncomplete));
    return undefined;
  }
  flushSync();
  commit();
  animating.isApplying = true;
  try {
    return flushSync(fn);
  } finally {
    try {
      flushSync();
    } finally {
      animating.isApplying = false;
      commit(animation, oncomplete);
      for (const later of animating.later.splice(0)) {
        try {
          later();
        } catch (error) {
          report(error);
        }
      }
    }
  }
}

function changeAttribute(element: ElementNode, name: string): void {
  if (element.state !== State.Native) return;
  let changed = changedAttributes.get(element);
  if (changed == null) {
    changed = new Set();
    changedAttributes.set(element, changed);
  }
  changed.add(name);
  schedule();
}

function materialize(node: ChildNode): void {
  outros.delete(node.nodeId);
  node.state = State.Pending;
  pending.push(node);
  schedule();
}

function unmark(node: ChildNode): void {
  node.state = State.Local;
  if (node.kind !== "element") return;
  tracked.delete(node);
  for (let child = node.first; child != null; child = child.next) {
    if (child.state !== State.Local) unmark(child);
  }
}

function discard(node: ChildNode): void {
  if (node.state === State.Native) {
    send(opcodes.remove, node.nodeId);
    if (node.kind === "element" && isTransitioned(node)) {
      const handlers = handlersOf(node, "outroend");
      if (handlers.length > 0)
        outros.set(node.nodeId, { element: node, handlers });
    }
  }
  unmark(node);
}

function isTransitioned(element: ElementNode): boolean {
  return ["transition", "in", "out"].some(
    (name) => effective(element, name) != null,
  );
}

function track<T extends FragmentNode | ChildNode>(node: T): T {
  finalizer.register(node, node.nodeId);
  stats.live++;
  return node;
}

function detach(node: ChildNode): void {
  const { parent, prev, next } = node;
  if (parent == null) return;
  if (prev == null) parent.first = next;
  else prev.next = next;
  if (next == null) parent.last = prev;
  else next.prev = prev;
  node.parent = node.prev = node.next = null;
}

function place(parent: ParentNode, node: ChildNode): void {
  if (parent.state === State.Local) {
    if (node.state !== State.Local) discard(node);
    return;
  }
  if (node.state === State.Pending) return;
  if (node.state === State.Native) {
    if (parent.state === State.Native) {
      send(opcodes.move, parent.nodeId, anchorId(node), node.nodeId);
      return;
    }
    discard(node);
  }
  if (isMaterial(node)) materialize(node);
}

function insertChild(
  parent: ParentNode,
  node: ChildNode,
  anchor: ChildNode | null,
): void {
  detach(node);
  const prev = anchor == null ? parent.last : anchor.prev;
  node.parent = parent;
  node.prev = prev;
  node.next = anchor;
  if (prev == null) parent.first = node;
  else prev.next = node;
  if (anchor == null) parent.last = node;
  else anchor.prev = node;
  place(parent, node);
  if (contextualElements.live.size > 0) contextualElements.dirty = true;
  if (focusDelegation.count > 0 && isElement(node)) refreshFocusTargets(node);
}

const dispatchers = new Set([
  "a",
  "button",
  "details",
  "dialog",
  "form",
  "iframe",
  "img",
  "input",
  "select",
  "textarea",
]);
const observedEvents = new Set([
  "a11yactivate",
  "a11yescape",
  "a11ymagictap",
  "accessibilityfocusedchange",
  "blur",
  "delete",
  "drop",
  "dragstart",
  "editingchange",
  "expandedchange",
  "focus",
  "focuschange",
  "introend",
  "move",
  "outroend",
  "primaryaction",
  "refresh",
  "reservedregionschange",
  "resize",
  "scroll",
  "scrollidchange",
  "selectionchange",
  "sortchange",
  "submit",
  "tipaction",
]);

function handlersOf(element: ElementNode, type: string): Array<Handler> {
  const found: Array<Handler> = [];
  const listeners = element.listeners ?? [];
  for (const listener of listeners)
    if (listener.type === type) found.push(listener.handler);
  return found;
}

function findListener(
  element: ElementNode,
  type: string,
  handler?: Handler,
  isCapture = false,
): Listener | undefined {
  return element.listeners?.find(
    (listener) =>
      listener.type === type &&
      (handler == null ||
        (listener.handler === handler && listener.capture === isCapture)),
  );
}

function listen(
  element: ElementNode,
  type: string,
  handler: Handler,
  options: ListenOptions = {},
): void {
  const isCapture = options.capture === true;
  if (findListener(element, type, handler, isCapture) != null) return;
  index(element);
  const isFirst = findListener(element, type) == null;
  const listener: Listener = {
    type,
    handler,
    capture: isCapture,
    once: options.once === true,
    binding: options.binding === true,
  };
  const wasDelegating = isFocusDelegate(element);
  if (element.listeners == null) element.listeners = [listener];
  else if (listener.binding) element.listeners.unshift(listener);
  else element.listeners.push(listener);
  if (isFirst && isObserved(element, type)) updateListens(element);
  if (wasDelegating || !isFocusDelegate(element)) return;
  focusDelegation.count += 1;
  refreshFocusTargets(element);
}

function unlisten(
  element: ElementNode,
  type: string,
  handler: Handler,
  isCapture = false,
): void {
  const listener = findListener(element, type, handler, isCapture);
  if (listener == null || element.listeners == null) return;
  const wasDelegating = isFocusDelegate(element);
  element.listeners =
    element.listeners.length === 1
      ? null
      : element.listeners.filter((entry) => entry !== listener);
  if (isObserved(element, type) && findListener(element, type) == null)
    updateListens(element);
  if (!wasDelegating || isFocusDelegate(element)) return;
  focusDelegation.count -= 1;
  refreshFocusTargets(element);
}

export function attachSignal(
  node: unknown,
  descriptor: { id: number } & Record<string, unknown>,
): () => void {
  if (!isElement(node)) return () => {};
  const without = (): Array<{ id: number }> => {
    const current = node.attrs?.signals;
    return Array.isArray(current)
      ? (current as Array<{ id: number }>).filter(
          (entry) => entry.id !== descriptor.id,
        )
      : [];
  };
  const write = (list: Array<{ id: number }>): void => {
    if (list.length > 0) setOwnAttribute(node, "signals", list);
    else deleteOwnAttribute(node, "signals");
    changeAttribute(node, "signals");
  };
  write([...without(), descriptor]);
  return () => {
    write(without());
  };
}

export function bind(
  attribute: string,
  set: (value: unknown) => void,
  get?: () => unknown,
): (node: unknown) => () => void {
  return (element) => {
    if (!isElement(element)) return () => {};
    const events =
      bindings[element.localName]?.[attribute] ??
      sharedBindings[attribute] ??
      (isNative(element.localName) ? { [`${attribute}change`]: null } : {});
    if (get != null && attribute === "value" && element.localName === "select")
      settleSelect(element, get, set);
    const handlers: Array<[string, Handler]> = [];
    for (const [type, constant] of Object.entries(events)) {
      const handler: Handler = (payload) => {
        set(constant ?? payload);
      };
      handlers.push([type, handler]);
      listen(element, type, handler, { binding: true });
    }
    return () => {
      for (const [type, handler] of handlers) unlisten(element, type, handler);
    };
  };
}

type GroupMember = { element: ElementNode; value: () => unknown };

function ancestry(node: ChildNode): Array<ChildNode | ParentNode> {
  const chain: Array<ChildNode | ParentNode> = [node];
  for (
    let parent = node.parent;
    parent != null;
    parent = parent.kind === "element" ? parent.parent : null
  )
    chain.push(parent);
  return chain;
}

function isBefore(a: ElementNode, b: ElementNode): boolean {
  const first = ancestry(a);
  const second = ancestry(b);
  for (const [depth, node] of second.entries()) {
    const index = first.indexOf(node);
    if (index === -1) continue;
    if (index === 0) return true;
    if (depth === 0) return false;
    const left = first[index - 1];
    const right = second[depth - 1];
    for (
      let sibling = left?.kind === "fragment" ? null : (left?.next ?? null);
      sibling != null;
      sibling = sibling.next
    )
      if (sibling === right) return true;
    return false;
  }
  return false;
}

export function isCheckedIn(
  kind: string,
  value: unknown,
  own: unknown,
): boolean {
  return kind === "checkbox"
    ? Array.isArray(value) && value.includes(own)
    : Object.is(value, own);
}

export function group(
  groups: Map<string, Array<GroupMember>>,
  indexes: Array<number>,
  value: () => unknown,
  get: () => unknown,
  set: (value: unknown) => void,
  kind: string,
): (node: unknown) => () => void {
  return (element) => {
    if (!isElement(element)) return () => {};
    const key = indexes.join(",");
    const members = groups.get(key) ?? [];
    groups.set(key, members);
    const member: GroupMember = { element, value };
    members.push(member);
    const handler: Handler = (payload) => {
      const own = value();
      if (kind !== "checkbox") {
        if (payload !== false) set(own);
        return;
      }
      const current = get();
      const checked = new Set<unknown>();
      const ordered = members.toSorted((a, b) =>
        isBefore(a.element, b.element) ? -1 : 1,
      );
      for (const entry of ordered) {
        const isChecked =
          entry === member
            ? payload === true
            : isCheckedIn(kind, current, entry.value());
        if (isChecked) checked.add(entry.value());
      }
      if (payload !== true) checked.delete(own);
      set([...checked]);
    };
    listen(element, "change", handler, { binding: true });
    return () => {
      unlisten(element, "change", handler);
      members.splice(members.indexOf(member), 1);
      if (members.length === 0) groups.delete(key);
    };
  };
}

function setOwnAttribute(
  element: ElementNode,
  name: string,
  value: unknown,
): void {
  element.attrs ??= Object.create(null) as Attributes;
  element.attrs[name] = value;
}

function deleteOwnAttribute(element: ElementNode, name: string): void {
  if (element.attrs != null) Reflect.deleteProperty(element.attrs, name);
}

const hostClicks: ReadonlySet<string> = new Set([
  "a",
  "button",
  "input",
  "label",
  "option",
  "select",
  "sn-link",
  "summary",
  "textarea",
]);

const hostNames: Readonly<Record<string, string>> = {
  dragenter: "droptargetchange",
  dragleave: "droptargetchange",
  dragover: "droptargetchange",
  gesturechange: "pinch",
  gestureend: "pinch",
  gesturestart: "pinch",
  keydown: "keypress",
  pointercancel: "pointer",
  pointerdown: "pointer",
  pointerenter: "hover",
  pointerleave: "hover",
  pointermove: "hover pointer",
  pointerup: "pointer",
  scrollend: "scrollphase",
  snscrollphase: "scrollphase",
};

function hostTypes(element: ElementNode, type: string): ReadonlyArray<string> {
  if (isNative(element.localName)) return [type];
  if (type === "click")
    return [hostClicks.has(element.localName) ? type : "tap"];
  return (hostNames[type] ?? type).split(" ");
}

function hasOwnGesture(element: ElementNode, gesture: string): boolean {
  return (
    element.listeners?.some(({ type }) =>
      hostTypes(element, type).includes(gesture),
    ) === true
  );
}

function isObserved(element: ElementNode, type: string): boolean {
  return (
    observedEvents.has(type) ||
    isNative(element.localName) ||
    hostTypes(element, type).some((host) => host !== type)
  );
}

function updateListens(element: ElementNode): void {
  const types = new Set<string>();
  const listeners = element.listeners ?? [];
  for (const { type } of listeners)
    if (isObserved(element, type))
      for (const host of hostTypes(element, type)) types.add(host);
  if (isFocusDelegated(element)) {
    types.add("focus");
    types.add("blur");
  }
  if (types.size > 0)
    setOwnAttribute(
      element,
      "listens",
      [...types].toSorted((a, b) => a.localeCompare(b)),
    );
  else deleteOwnAttribute(element, "listens");
  changeAttribute(element, "listens");
}

const reactiveElements = new Map<number, WeakRef<ElementNode>>();
const containerWidths = new WeakMap<ElementNode, number>();
const noClasses: Resolution = {
  attrs: {},
  reactive: false,
  contextual: false,
  signature: "",
  unmatched: [],
  misplaced: [],
};

function containersOf(element: ElementNode): Record<string, number> {
  const widths: Record<string, number> = {};
  const seen = new Set<string>();
  let node: ParentNode | null = element.parent;
  while (node != null && isElement(node)) {
    const name = containerName(node);
    if (name != null && !seen.has(name)) {
      seen.add(name);
      const width = containerWidths.get(node);
      if (width != null) widths[name] = width;
    }
    node = node.parent;
  }
  if (!seen.has("")) widths[""] = environment.viewportWidth;
  return widths;
}

function classState(element: ElementNode): ClassState {
  const disabled = element.attrs?.disabled;
  const isRtl = environment.layoutDirection === "rightToLeft";
  const { top, bottom, leading, trailing } = environment.safeAreaInsets;
  let containers: Record<string, number> | null = null;
  let ancestors: ReturnType<typeof ancestorsOf> | null = null;
  return {
    dark: environment.colorScheme === "dark",
    width: environment.viewportWidth,
    height: environment.viewportHeight,
    reduceMotion: environment.reduceMotion,
    rtl: isRtl,
    disabled: disabled != null && disabled !== false,
    platform: environment.platform,
    idiom: environment.idiom,
    increaseContrast: environment.increaseContrast,
    insets: {
      top,
      bottom,
      left: isRtl ? trailing : leading,
      right: isRtl ? leading : trailing,
    },
    pixelRatio: environment.pixelRatio,
    fontScale: environment.fontScale,
    get containers() {
      containers ??= containersOf(element);
      return containers;
    },
    get ancestors() {
      ancestors ??= ancestorsOf(element);
      return ancestors;
    },
  };
}

function ancestorsOf(
  element: ElementNode,
): Array<{ tag: string; classes: ReadonlySet<string> }> {
  const ancestors: Array<{ tag: string; classes: ReadonlySet<string> }> = [];
  for (
    let node: ParentNode | null = element.parent;
    node != null && isElement(node);
    node = node.parent
  )
    ancestors.push({
      tag: node.localName,
      classes: new Set(node.classes?.value?.split(/\s+/)),
    });
  return ancestors;
}

function classInputs(value: HostEnvironment): string {
  return JSON.stringify([
    value.colorScheme,
    value.viewportWidth,
    value.viewportHeight,
    value.reduceMotion,
    value.layoutDirection,
    value.increaseContrast,
    value.safeAreaInsets,
    value.pixelRatio,
    value.fontScale,
  ]);
}

function reportClass(element: ElementNode, resolution: Resolution): void {
  const tag = element.tag;
  const location = locationOf(element);
  for (const token of resolution.unmatched) {
    warnOnce(
      `class ${token}`,
      `class "${token}" isn't a Tailwind utility in this build. Add the file that uses it to tailwind({ sources }), or check the spelling.`,
      { element: tag, attribute: "class", value: token, location },
    );
  }
  for (const token of resolution.misplaced) {
    warnOnce(
      `<${tag}> class ${token}`,
      `class "${token}" has no effect on <${tag}>.`,
      { element: tag, attribute: "class", value: token, location },
    );
  }
}

function reportResolution(element: ElementNode, resolution: Resolution): void {
  reportClass(element, resolution);
  if (element.localName === "label") return;
  for (const key of Object.keys(resolution.attrs))
    if (key !== "boxstyle" && key !== "boxqueries")
      checkAttribute(element.localName, key, locationOf(element));
}

function declare(element: ElementNode, names: Iterable<string>): void {
  element.declared ??= new Set();
  for (const name of names) element.declared.add(name);
}

function follow(
  registry: Map<number, WeakRef<ElementNode>>,
  element: ElementNode,
  isOn: boolean,
): void {
  if (isOn) registry.set(element.nodeId, new WeakRef(element));
  else registry.delete(element.nodeId);
}

function applyClass(element: ElementNode, value: string | null): void {
  const classes = element.classes;
  resolveStyles(element, value, classes?.style ?? null, classes?.token ?? null);
  if (!hasContextRules() || element.first == null) {
    return;
  }

  contextualElements.dirty = true;
  schedule();
}

function applyStyle(element: ElementNode, text: string | null): void {
  let token: string | null = null;
  if (text != null) {
    const result = inlineToken(text);
    token = result.token;
    if (isDevelopment)
      for (const problem of result.problems)
        warnOnce(`style ${problem}`, `style ${problem}`, {
          element: element.tag,
          attribute: "style",
          value: text,
          location: locationOf(element),
        });
  }
  resolveStyles(element, element.classes?.value ?? null, text, token);
}

function restyle(element: ElementNode): void {
  const { classes } = element;
  if (classes == null) resolveStyles(element, null, null, null);
  else resolveStyles(element, classes.value, classes.style, classes.token);
}

function didApplyStyling(
  element: ElementNode,
  name: string,
  value: unknown,
): boolean {
  const text = value == null ? null : String(value);
  if (name === "class") applyClass(element, text);
  else if (name === "style" && !hasNativeStyle(element.localName))
    applyStyle(element, text);
  else return false;
  return true;
}

function resolveStyles(
  element: ElementNode,
  value: string | null,
  style: string | null,
  token: string | null,
): void {
  const tokens = token == null ? (value ?? "") : `${value ?? ""} ${token}`;
  if (tokens !== "" && element.state !== State.Native)
    declare(element, attributesOf(element.localName, tokens));
  if (tokens !== "") stats.classResolves++;
  const resolution =
    tokens.trim() === ""
      ? noClasses
      : resolveWith(element.localName, tokens, () => classState(element));
  if (isDevelopment && value != null && !isMarkup(element.localName))
    reportResolution(element, resolution);
  follow(reactiveElements, element, resolution.reactive);
  follow(contextualElements.live, element, resolution.contextual);
  if (resolution.attrs.container !== undefined) index(element);
  const previous = element.classes?.derived ?? noAttributes;
  element.classes =
    value == null && style == null
      ? null
      : {
          value,
          style,
          token,
          tokens,
          derived: resolution.attrs,
          reactive: resolution.reactive,
          contextual: resolution.contextual,
          signature: resolution.signature,
        };
  updateDerived(element, previous, resolution.attrs);
}

function updateDerived(
  element: ElementNode,
  previous: Attributes,
  next: Attributes,
): void {
  if (previous === next) return;
  const changed: Array<string> = [];
  for (const [key, value] of Object.entries(previous)) {
    if (value !== undefined && derivedAttribute(element, key) !== value)
      changed.push(key);
  }
  for (const [key, value] of Object.entries(next)) {
    if (
      value !== undefined &&
      (Object.hasOwn(previous, key) ? previous[key] : undefined) !== value
    )
      changed.push(key);
  }
  for (const key of changed)
    if (!hasOwnAttribute(element, key)) changeAttribute(element, key);
}

function isDescendant(element: ElementNode, ancestor: ElementNode): boolean {
  for (
    let node: ParentNode | null = element.parent;
    node != null && isElement(node);
    node = node.parent
  )
    if (node === ancestor) return true;
  return false;
}

function reapplyReactive(container?: ElementNode): void {
  for (const [id, reference] of reactiveElements) {
    const element = reference.deref();
    if (element?.classes?.reactive !== true) reactiveElements.delete(id);
    else if (container == null || isDescendant(element, container))
      refresh(element, element.classes);
  }
}

function refresh(element: ElementNode, classes: Classes): void {
  if (
    classSignature(element.localName, classes.tokens, classState(element)) !==
    classes.signature
  )
    restyle(element);
}

function reapplyContextual(): void {
  contextualElements.dirty = false;
  for (const [id, reference] of contextualElements.live) {
    const element = reference.deref();
    if (element?.classes?.contextual !== true)
      contextualElements.live.delete(id);
    else refresh(element, element.classes);
  }
}

observeEnvironment((previous) => {
  if (classInputs(previous) === classInputs(environment)) return;
  reapplyReactive();
});

function containerName(element: ElementNode): string | null {
  const name = effective(element, "container");
  return typeof name === "string" ? name : null;
}

const INLINE_INSETS: ReadonlySet<number> = new Set([30, 32, 34, 36]);

function inlineInsets(element: ElementNode): number {
  const style = effective(element, "boxstyle");
  if (!Array.isArray(style)) return 0;
  let insets = 0;
  let index = 0;
  while (index < style.length) {
    const tag: unknown = style[index];
    if (typeof tag !== "number" || tag > 42) break;
    const value: unknown = style[index + 2];
    if (
      typeof value === "number" &&
      style[index + 1] === 1 &&
      INLINE_INSETS.has(tag)
    )
      insets += value;
    index += tag <= 18 ? 2 : 3;
  }
  return insets;
}

function containerResized(element: ElementNode, payload: unknown): void {
  if (
    typeof payload !== "object" ||
    payload == null ||
    !("width" in payload) ||
    typeof payload.width !== "number"
  )
    return;
  const width = Math.max(payload.width - inlineInsets(element), 0);
  if (containerWidths.get(element) === width) return;
  containerWidths.set(element, width);
  reapplyReactive(element);
}

function isInvalidSelection(
  element: ElementNode,
  name: string,
  value: unknown,
): boolean {
  if (
    name !== "value" ||
    value === "" ||
    Array.isArray(value) ||
    element.localName !== "select" ||
    !isOn(element.attrs?.multiple)
  )
    return false;
  if (isDevelopment)
    console.warn(
      "%c[svelte] select_multiple_invalid_value\n%cThe `value` property of a `<select multiple>` element should be an array, but it received a non-array value. The selection will be kept as is.\nhttps://svelte.dev/e/select_multiple_invalid_value",
      "bold",
      "normal",
    );
  return true;
}

const renderer = createRenderer<{
  fragment: FragmentNode;
  element: ElementNode;
  text: TextNode;
  comment: TextNode;
}>({
  createFragment() {
    return track({
      kind: "fragment",
      nodeId: scheduler.nextId++,
      first: null,
      last: null,
      state: State.Local,
    });
  },
  createElement(name) {
    const element = track(new ElementNode(scheduler.nextId++, name));
    if (dispatchers.has(name)) index(element);
    return element;
  },
  createText(data) {
    return track({
      parent: null,
      prev: null,
      next: null,
      state: State.Local,
      kind: "text",
      nodeId: scheduler.nextId++,
      data,
    });
  },
  createComment(data) {
    return track({
      parent: null,
      prev: null,
      next: null,
      state: State.Local,
      kind: "comment",
      nodeId: scheduler.nextId++,
      data,
    });
  },

  getNodeType(node) {
    return node.kind;
  },
  getText(node) {
    return node.data;
  },
  setText(node, text) {
    node.data = text;
    if (node.state === State.Native) {
      changedTexts.add(node);
      schedule();
    } else if (node.state === State.Local && node.parent != null) {
      place(node.parent, node);
    }
  },

  getAttribute(element, name) {
    if (name === "class") return element.classes?.value ?? null;
    if (name === "style" && !hasNativeStyle(element.localName))
      return element.classes?.style ?? null;
    const value = element.attrs?.[name];
    return value == null ? null : String(value);
  },
  setAttribute(element, name, value: unknown) {
    if (name === "data-declare" || name === "data-declare-classes") {
      if (element.state !== State.Native)
        declare(
          element,
          name === "data-declare"
            ? String(value).split(" ")
            : attributesOf(element.localName, String(value)),
        );
      return;
    }
    if (
      didApplyStyling(element, name, value) ||
      isInvalidSelection(element, name, value)
    )
      return;
    if (isDevelopment && name !== "data-loc") {
      checkAttribute(element.localName, name, locationOf(element));
      checkValue(element.tag, name, value, locationOf(element));
    }
    if (controlledNames.has(name)) {
      index(element);
      forgetLive(element, name);
    } else if (
      name === "container" ||
      (name === "href" && element.localName === "a")
    )
      index(element);
    setOwnAttribute(element, name, value);
    changeAttribute(element, name);
    if (name === "disabled" && element.classes?.reactive === true)
      restyle(element);
  },
  removeAttribute(element, name) {
    if (didApplyStyling(element, name, null)) return;
    if (controlledNames.has(name)) forgetLive(element, name);
    deleteOwnAttribute(element, name);
    changeAttribute(element, name);
    if (name === "disabled" && element.classes?.reactive === true)
      restyle(element);
  },
  hasAttribute(element, name) {
    if (name === "class") return element.classes?.value != null;
    if (name === "style" && !hasNativeStyle(element.localName))
      return element.classes?.style != null;
    return hasOwnAttribute(element, name);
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
    if (anchor?.parent === null) return;
    if (node.kind !== "fragment") {
      insertChild(parent, node, anchor);
      return;
    }
    let child = node.first;
    while (child != null) {
      const next = child.next;
      insertChild(parent, child, anchor);
      child = next;
    }
  },
  remove(node) {
    detach(node);
    discard(node);
  },

  addEventListener(
    target: ElementNode | EventTarget,
    type,
    handler: Handler,
    options?: AddEventListenerOptions,
  ) {
    if (isElement(target)) listen(target, type, handler, options);
    else target.addEventListener(type, handler, options);
  },
  removeEventListener(
    target: ElementNode | EventTarget,
    type,
    handler: Handler,
    options?: EventListenerOptions,
  ) {
    if (isElement(target))
      unlisten(target, type, handler, options?.capture === true);
    else target.removeEventListener(type, handler, options);
  },
});

function controlledBy(
  table: Readonly<Record<string, Readonly<Record<string, boolean | null>>>>,
): Record<string, string> {
  const events: Record<string, string> = {};
  for (const [attribute, bound] of Object.entries(table)) {
    if (attribute === "files") continue;
    for (const type of Object.keys(bound)) events[type] = attribute;
  }
  return events;
}

const controlledAttributes = new Map<string, Record<string, string>>(
  Object.entries(bindings).map(([element, attributes]) => [
    element,
    controlledBy(attributes),
  ]),
);
const sharedControlledAttributes = controlledBy(sharedBindings);

const tasks = new Map<number, AbortController>();

function awaitHandlers(
  element: ElementNode,
  request: number,
  results: Array<unknown>,
): void {
  void Promise.allSettled(results).then((outcomes) => {
    const signal = tasks.get(request)?.signal;
    tasks.delete(request);
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status !== "rejected" || signal?.aborted === true) continue;
      const result = results[index];
      if (result instanceof Promise) reportRejection(result, outcome.reason);
      else report(outcome.reason);
    }
    invoke(element, "settled", { request });
  });
}

function call(
  handler: Handler,
  argument: unknown,
  request: number | undefined,
  results: Array<unknown>,
  self?: unknown,
): void {
  try {
    const result = handler.call(self, argument);
    if (request == null && result instanceof Promise)
      void result.then(undefined, (error: unknown) => {
        reportRejection(result, error);
      });
    results.push(result);
  } catch (error) {
    report(error);
  }
}

function run(handlers: Array<Handler>, argument: unknown): void {
  for (const handler of handlers) call(handler, argument, undefined, []);
}

function startTask(request: number | undefined): AbortSignal {
  const controller = new AbortController();
  if (request != null) tasks.set(request, controller);
  return controller.signal;
}

globalThis.__svelteBundle = { version, protocol };

globalThis.__svelteAnimationEnd = (completion) => {
  const oncomplete = completions.get(completion);
  completions.delete(completion);
  if (oncomplete != null) run([oncomplete], undefined);
};

function didDispatchWithoutElement(
  id: number,
  type: string,
  payload: unknown,
): boolean {
  if (type === "taskcancel") {
    if (typeof payload === "number") tasks.get(payload)?.abort();
    return true;
  }
  if (type !== "outroend") return false;
  const outro = outros.get(id);
  outros.delete(id);
  if (outro == null) return true;
  const event = trust(new CustomEventShim(type, { detail: payload }));
  event.target = outro.element;
  event.currentTarget = outro.element;
  event.eventPhase = EventShim.AT_TARGET;
  run(outro.handlers, event);
  return true;
}

type LinkRouter = {
  resolve: (href: string) => URL | null;
  follow: (target: URL, isReplacing: boolean) => void;
};

const linkRouting: { router: LinkRouter | null } = { router: null };
const replacingValues = new Set<unknown>(["", true, "true"]);

export function routeLinks(router: LinkRouter): void {
  linkRouting.router = router;
}

async function openLink(href: string): Promise<void> {
  const opened = links.open(href);
  try {
    await opened;
  } catch (error) {
    reportRejection(opened, error);
  }
}

function followLink(clicked: ElementNode): void {
  let element: ParentNode | null = clicked;
  while (element != null && isElement(element) && element.localName !== "a")
    element = element.parent;
  if (element == null || !isElement(element)) return;
  const href = effective(element, "href");
  if (typeof href !== "string" || href === "") return;
  const { router } = linkRouting;
  const target = router?.resolve(href);
  if (router != null && target != null) {
    router.follow(
      target,
      replacingValues.has(effective(element, "data-sveltekit-replacestate")),
    );
    return;
  }
  if (URL.canParse(href)) {
    void openLink(href);
  } else if (isDevelopment) {
    console.warn(
      `<a href="${href}"> is not a route in this app, so tapping it does nothing. Add the route, or use a full URL such as https://example.com to open a web page.`,
    );
  }
}

const htmlElements = new Set([
  "button",
  "details",
  "dialog",
  "article",
  "aside",
  "div",
  "fieldset",
  "footer",
  "form",
  "header",
  "iframe",
  "input",
  "label",
  "legend",
  "main",
  "meter",
  "nav",
  "optgroup",
  "option",
  "output",
  "progress",
  "section",
  "select",
  "summary",
  "textarea",
  "time",
]);
const controls = new Set(["button", "input", "select", "textarea"]);
const listedControls = new Set([...controls, "fieldset", "output"]);

function isFocusDelegate(element: ElementNode): boolean {
  return (
    element.listeners?.some(
      ({ type }) => type === "focusin" || type === "focusout",
    ) === true
  );
}

function isFocusDelegated(element: ElementNode): boolean {
  if (focusDelegation.count === 0 || !controls.has(element.localName))
    return false;
  for (
    let node: ParentNode | null = element;
    node != null && isElement(node);
    node = node.parent
  )
    if (isFocusDelegate(node)) return true;
  return false;
}

function refreshFocusTargets(root: ElementNode): void {
  const targets = descendants(root, controls);
  if (controls.has(root.localName)) targets.push(root);
  for (const target of targets) {
    const listens = target.attrs?.listens;
    const isReporting = Array.isArray(listens) && listens.includes("focus");
    if (isReporting !== isFocusDelegated(target)) updateListens(target);
  }
}
const textTypes = new Set([
  "text",
  "email",
  "search",
  "tel",
  "url",
  "password",
  "number",
]);
const payloadEvents = new Set([
  "a11yactivate",
  "a11yescape",
  "a11ymagictap",
  "accessibilityfocusedchange",
  "focuschange",
  "introend",
  "outroend",
  "refresh",
  "reservedregionschange",
  "resize",
  "scroll",
  "scrollidchange",
  "tipaction",
]);
const bubblingEvents = new Set([
  "pointercancel",
  "change",
  "click",
  "dragenter",
  "dragleave",
  "dragover",
  "dragstart",
  "drop",
  "gesturechange",
  "gestureend",
  "gesturestart",
  "input",
  "pointerdown",
  "pointermove",
  "pointerup",
  "reset",
  "selectionchange",
  "submit",
]);
const cancelableEvents = new Set([
  "cancel",
  "click",
  "dragenter",
  "dragover",
  "dragstart",
  "drop",
  "invalid",
  "keydown",
  "reset",
  "submit",
]);
const domKeys: Record<string, string> = {
  return: "Enter",
  escape: "Escape",
  delete: "Backspace",
  deleteforward: "Delete",
  tab: "Tab",
  space: " ",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  clear: "Clear",
};

type Live = {
  value?: unknown;
  files?: unknown;
  checked?: unknown;
  selection?: unknown;
  open?: unknown;
  message?: unknown;
  document?: unknown;
  badInput?: unknown;
};

const dispatchState: { isCanceled: boolean; gesture: string | null } = {
  isCanceled: false,
  gesture: null,
};
const spanRects = new WeakMap<
  ElementNode,
  { bounds: DOMRectShim; lines: Array<DOMRectShim> }
>();
const lives = new WeakMap<ElementNode, Live>();
const returnValues = new WeakMap<ElementNode, string>();

function isHTML(name: string): boolean {
  return htmlElements.has(name) || isMarkup(name);
}

function isDOMEvent(element: ElementNode, type: string): boolean {
  return isHTML(element.localName) && !payloadEvents.has(type);
}

function isOn(value: unknown): boolean {
  return value != null && value !== false && value !== "false";
}

function textOf(element: ElementNode, name: string): string {
  const value = effective(element, name);
  return value == null || value === false ? "" : String(value);
}

function typeOf(element: ElementNode): string {
  const type = textOf(element, "type");
  if (element.localName === "input") return type === "" ? "text" : type;
  if (element.localName === "button") return type === "" ? "submit" : type;
  if (element.localName === "textarea") return "textarea";
  if (element.localName === "select")
    return isOn(effective(element, "multiple"))
      ? "select-multiple"
      : "select-one";
  return type;
}

function isCheckable(element: ElementNode): boolean {
  const type = typeOf(element);
  return (
    element.localName === "input" && (type === "checkbox" || type === "radio")
  );
}

function isFileInput(element: ElementNode): boolean {
  return element.localName === "input" && typeOf(element) === "file";
}

function filesOf(element: ElementNode): FileListShim {
  const files = liveOf(element, "files");
  if (files instanceof FileListShim) return files;
  return new FileListShim(
    Array.isArray(files)
      ? files.filter((file): file is FileShim => file instanceof FileShim)
      : [],
  );
}

function isTextControl(element: ElementNode): boolean {
  return (
    element.localName === "textarea" ||
    (element.localName === "input" && textTypes.has(typeOf(element)))
  );
}

function isDisabledControl(element: ElementNode): boolean {
  return (
    controls.has(element.localName) && isOn(effective(element, "disabled"))
  );
}

function liveOf(element: ElementNode, name: keyof Live): unknown {
  const live = lives.get(element);
  return live != null && Object.hasOwn(live, name)
    ? live[name]
    : effective(element, name);
}

function updateLive(
  element: ElementNode,
  type: string,
  payload: unknown,
): void {
  const live = lives.get(element) ?? {};
  switch (type) {
    case "input":
    case "change": {
      if (isCheckable(element)) live.checked = payload;
      else if (isFileInput(element)) live.files = payload;
      else if (controls.has(element.localName)) live.value = payload;
      break;
    }
    case "selectionchange": {
      live.selection = payload;
      break;
    }
    case "toggle": {
      live.open = payload;
      break;
    }
    case "invalid": {
      live.message = payload;
      break;
    }
    case "load": {
      live.document = payload;
      break;
    }
    default: {
      return;
    }
  }
  lives.set(element, live);
}

function forgetLive(element: ElementNode, name: string): void {
  const live = lives.get(element);
  if (live != null) Reflect.deleteProperty(live, name);
}

function numberOf(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || value.trim() === "") return null;
  const number = Number(value);
  return Number.isNaN(number) ? null : number;
}

function rangeOf(element: ElementNode): { start: number; end: number } | null {
  const range = liveOf(element, "selection");
  if (typeof range !== "object" || range == null) return null;
  const { start, end } = range as Record<string, unknown>;
  return typeof start === "number" && typeof end === "number"
    ? { start, end }
    : null;
}

function isMatching(pattern: string, value: string): boolean {
  try {
    return new RegExp(`^(?:${pattern})$`, "u").test(value);
  } catch {
    return true;
  }
}

const emailPattern =
  /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i;
const rangedTypes = new Set([
  "number",
  "range",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
]);

const inputs = new Set(["input"]);

function radioGroup(radio: ElementNode): Array<ElementNode> {
  const name = textOf(radio, "name");
  if (name === "") return [radio];
  let owner: ElementNode = radio;
  for (
    let node: ParentNode | null = radio.parent;
    node != null && isElement(node);
    node = node.parent
  ) {
    owner = node;
    if (node.localName === "form") break;
  }
  return descendants(owner, inputs).filter(
    (node) => typeOf(node) === "radio" && textOf(node, "name") === name,
  );
}

function isGroupChecked(radio: ElementNode): boolean {
  return (
    textOf(radio, "name") !== "" &&
    radioGroup(radio).some((node) => isOn(liveOf(node, "checked")))
  );
}

function isBad(element: ElementNode): boolean {
  return lives.get(element)?.badInput === true;
}

function validityOf(
  element: ElementNode,
  value: string,
  isChecked: boolean,
): ValidityState {
  const type = typeOf(element);
  const isEmpty = isCheckable(element)
    ? !isChecked && !(type === "radio" && isGroupChecked(element))
    : value === "";
  const pattern = effective(element, "pattern");
  const minimum = numberOf(effective(element, "minlength"));
  const maximum = numberOf(effective(element, "maxlength"));
  const isNumeric = type === "number" || type === "range";
  const compare = (bound: unknown): number => {
    if (value === "" || bound == null || !rangedTypes.has(type)) return 0;
    if (isNumeric) {
      const limit = numberOf(bound);
      return limit == null ? 0 : Math.sign(Number(value) - limit);
    }
    return value < String(bound) ? -1 : value > String(bound) ? 1 : 0;
  };
  const state = {
    valueMissing:
      isEmpty && isOn(effective(element, "required")) && !isReadOnly(element),
    typeMismatch:
      value !== "" &&
      ((type === "email" && !emailPattern.test(value)) ||
        (type === "url" && !URL.canParse(value))),
    patternMismatch:
      typeof pattern === "string" &&
      value !== "" &&
      !isMatching(pattern, value),
    tooLong: maximum != null && value.length > maximum,
    tooShort: minimum != null && value !== "" && value.length < minimum,
    rangeUnderflow: compare(effective(element, "min")) < 0,
    rangeOverflow: compare(effective(element, "max")) > 0,
    stepMismatch: false,
    badInput: isBad(element),
    customError: false,
  };
  return { ...state, valid: !Object.values(state).includes(true) };
}

function descendants(
  element: ElementNode,
  names: ReadonlySet<string>,
  found: Array<ElementNode> = [],
): Array<ElementNode> {
  for (let child = element.first; child != null; child = child.next) {
    if (child.kind !== "element") continue;
    if (names.has(child.localName)) found.push(child);
    descendants(child, names, found);
  }
  return found;
}

function isSubmitButton(element: ElementNode): boolean {
  const type = typeOf(element);
  return (
    (element.localName === "button" && type === "submit") ||
    (element.localName === "input" && (type === "submit" || type === "image"))
  );
}

function isButton(element: ElementNode): boolean {
  return (
    element.localName === "button" ||
    (element.localName === "input" &&
      ["submit", "image", "reset", "button"].includes(typeOf(element)))
  );
}

function firstLegend(fieldset: ElementNode): ElementNode | null {
  for (let child = fieldset.first; child != null; child = child.next)
    if (child.kind === "element" && child.localName === "legend") return child;
  return null;
}

function isReadOnly(element: ElementNode): boolean {
  if (!isOn(effective(element, "readonly"))) return false;
  const type = typeOf(element);
  return (
    isTextControl(element) ||
    (element.localName === "input" && type !== "range" && rangedTypes.has(type))
  );
}

function isBarred(element: ElementNode, form: ElementNode): boolean {
  if (isOn(effective(element, "disabled")) || isReadOnly(element)) return true;
  let inside: ElementNode = element;
  for (
    let node: ParentNode | null = element.parent;
    node !== form && node != null && isElement(node);
    node = node.parent
  ) {
    if (node.localName === "datalist") return true;
    if (
      node.localName === "fieldset" &&
      isOn(effective(node, "disabled")) &&
      firstLegend(node) !== inside
    )
      return true;
    inside = node;
  }
  return false;
}

class ElementNode extends EventTargetShim implements Container, Linked {
  readonly kind = "element";
  parent: ParentNode | null = null;
  prev: ChildNode | null = null;
  next: ChildNode | null = null;
  state: NodeState = State.Local;
  first: ChildNode | null = null;
  last: ChildNode | null = null;
  attrs: Attributes | null = null;
  declared: Set<string> | null = null;
  listeners: Array<Listener> | null = null;
  classes: Classes | null = null;
  readonly nodeId: number;
  readonly localName: string;

  constructor(nodeId: number, localName: string) {
    super();
    this.nodeId = nodeId;
    this.localName = localName;
  }

  #invalidControls(): Array<ElementNode> {
    const controls =
      this.localName === "form"
        ? descendants(this, listedControls).filter(
            (control) => !isBarred(control, this),
          )
        : [this];
    return controls.filter((control) => !control.validity.valid);
  }

  #toggle(isRadio: boolean): Array<[ElementNode, boolean]> {
    if (!isRadio) {
      const wasChecked = this.checked;
      this.checked = !wasChecked;
      return [[this, wasChecked]];
    }
    if (this.checked) return [];
    const changed: Array<[ElementNode, boolean]> = [];
    for (const radio of radioGroup(this)) {
      if (radio === this || !radio.checked) continue;
      changed.push([radio, true]);
      radio.checked = false;
    }
    changed.push([this, false]);
    this.checked = true;
    return changed;
  }

  #settleToggle(
    changed: Array<[ElementNode, boolean]>,
    isActivated: boolean,
  ): void {
    if (!isActivated) {
      for (const [radio, wasChecked] of changed) radio.checked = wasChecked;
      return;
    }
    if (changed.length === 0) return;
    for (const event of ["input", "change"])
      dispatchEvent(this, event, this.checked, undefined);
  }

  #selectable(): boolean {
    return isTextControl(this) && typeOf(this) !== "password";
  }

  override addEventListener(
    type: string,
    listener: unknown,
    options: boolean | AddEventListenerOptions = {},
  ): void {
    const handler = handlerOf(listener);
    const settings =
      typeof options === "boolean" ? { capture: options } : options;
    if (handler == null || settings.signal?.aborted === true) return;
    listen(this, type, handler, settings);
    settings.signal?.addEventListener("abort", () => {
      unlisten(this, type, handler, settings.capture === true);
    });
  }

  override removeEventListener(
    type: string,
    listener: unknown,
    options: boolean | EventListenerOptions = {},
  ): void {
    const handler = handlerOf(listener);
    const isCapture =
      typeof options === "boolean" ? options : options.capture === true;
    if (handler != null) unlisten(this, type, handler, isCapture);
  }

  override dispatchEvent(event: unknown): boolean {
    if (!(event instanceof EventShim))
      throw new TypeError('The "event" argument must be an instance of Event');
    if (event.eventPhase !== EventShim.NONE)
      throw new DOMExceptionShim(
        "The event is already being dispatched.",
        "InvalidStateError",
      );
    propagate(this, event, undefined, []);
    if (event.type === "click" && !event.defaultPrevented) followLink(this);
    return !event.defaultPrevented;
  }

  setPointerCapture(): void {
    invoke(this, "setPointerCapture");
  }

  get tag(): string {
    const source = this.attrs?.[sourceAttribute];
    return typeof source === "string" ? source : this.localName;
  }

  get tagName(): string {
    return this.localName.toUpperCase();
  }

  get nodeName(): string {
    return this.tagName;
  }

  get id(): string {
    return textOf(this, "id");
  }

  get name(): string {
    return textOf(this, "name");
  }

  get type(): string {
    return typeOf(this);
  }

  get dir(): string {
    return textOf(this, "dir");
  }

  set dir(value: string) {
    if (value !== this.dir) renderer.setAttribute(this, "dir", value);
  }

  get href(): string {
    return textOf(this, "href");
  }

  get src(): string {
    return textOf(this, "src");
  }

  get alt(): string {
    return textOf(this, "alt");
  }

  get disabled(): boolean {
    return isOn(effective(this, "disabled"));
  }

  get required(): boolean {
    return isOn(effective(this, "required"));
  }

  get multiple(): boolean {
    return isOn(effective(this, "multiple"));
  }

  get open(): boolean {
    return isOn(liveOf(this, "open"));
  }

  get returnValue(): string {
    return returnValues.get(this) ?? "";
  }

  set returnValue(value: string) {
    returnValues.set(this, value);
  }

  show(): void {
    openDialog(this);
  }

  showModal(): void {
    openDialog(this);
  }

  close(returnValue?: string): void {
    closeDialog(this, returnValue);
  }

  requestClose(returnValue?: string): void {
    const wasCanceled = dispatchState.isCanceled;
    dispatchState.isCanceled = false;
    requestDialogClose(this, returnValue);
    dispatchState.isCanceled = wasCanceled;
  }

  set value(value: unknown) {
    renderer.setAttribute(this, "value", value);
  }

  set checked(value: boolean) {
    renderer.setAttribute(this, "checked", value);
  }

  get value(): unknown {
    if (isBad(this)) return "";
    if (isFileInput(this)) {
      const first = filesOf(this).item(0);
      return first == null ? "" : `C:\\fakepath\\${first.name}`;
    }
    if (isCheckable(this))
      return effective(this, "value") == null ? "on" : textOf(this, "value");
    const raw = liveOf(this, "value");
    if (this.localName === "select")
      return (Array.isArray(raw) ? (raw[0] as unknown) : raw) ?? "";
    return raw == null ? "" : String(raw);
  }

  get valueAsNumber(): number {
    if (isBad(this)) return NaN;
    return numberOf(liveOf(this, "value")) ?? NaN;
  }

  get checked(): boolean {
    return isOn(liveOf(this, "checked"));
  }

  get selectedOptions(): Array<{ value: unknown }> {
    const raw = liveOf(this, "value");
    const values: Array<unknown> = Array.isArray(raw)
      ? raw
      : raw == null
        ? []
        : [raw];
    return values.map((value) => ({ value }));
  }

  get selectionStart(): number | null {
    return this.#selectable() ? (rangeOf(this)?.start ?? null) : null;
  }

  get selectionEnd(): number | null {
    return this.#selectable() ? (rangeOf(this)?.end ?? null) : null;
  }

  get files(): FileListShim | null {
    return isFileInput(this) ? filesOf(this) : null;
  }

  showPicker(): void {
    if (!isFileInput(this))
      throw new DOMExceptionShim(
        `showPicker() opens a picker only for file inputs, not <${this.localName}>`,
        "NotSupportedError",
      );
    if (!isDisabledControl(this)) invoke(this, "showPicker");
  }

  get form(): ElementNode | null {
    for (
      let node: ParentNode | null = this.parent;
      node != null && isElement(node);
      node = node.parent
    )
      if (node.localName === "form") return node;
    return null;
  }

  get validity(): ValidityState {
    const value = this.value;
    return validityOf(
      this,
      typeof value === "string" ? value : String(value),
      this.checked,
    );
  }

  get validationMessage(): string {
    const message = lives.get(this)?.message;
    return typeof message === "string" ? message : "";
  }

  get contentDocument(): { title: string; URL: string } | null {
    const page = lives.get(this)?.document;
    if (typeof page !== "object" || page == null) return null;
    const { title, url } = page as Record<string, unknown>;
    return { title: String(title ?? ""), URL: String(url ?? "") };
  }

  get elements(): Array<ElementNode> & {
    namedItem: (name: string) => ElementNode | RadioNodeListFacade | null;
  } {
    const found = descendants(this, listedControls);
    return Object.assign(found, {
      namedItem: (name: string) => {
        const matches = found.filter(
          (control) => control.name === name || control.id === name,
        );
        return matches.length > 1
          ? radioNodeList(matches)
          : (matches[0] ?? null);
      },
    });
  }

  [formEntries](submitter: unknown): Array<[string, string | FileShim]> {
    if (this.localName !== "form")
      throw new TypeError("FormData needs a form element");
    const sender = submitterNode(this, submitter);
    const entries: Array<[string, string | FileShim]> = [];
    for (const node of descendants(this, controls))
      if (!isBarred(node, this) && (node === sender || !isButton(node)))
        entries.push(...controlEntries(node));
    return entries;
  }

  get parentElement(): ElementNode | null {
    const { parent } = this;
    return parent != null && isElement(parent) ? parent : null;
  }

  getAttribute(name: string): string | null {
    if (name === "listens") return null;
    const value: unknown =
      name === "class" ? this.classes?.value : this.attrs?.[name];
    if (value == null || value === false) return null;
    return value === true ? "" : String(value);
  }

  hasAttribute(name: string): boolean {
    return this.getAttribute(name) != null;
  }

  contains(other: unknown): boolean {
    if (!(other instanceof ElementNode)) return false;
    return other === this || isDescendant(other, this);
  }

  checkValidity(): boolean {
    const invalid = this.#invalidControls();
    for (const control of invalid)
      control.dispatchEvent(new EventShim("invalid", { cancelable: true }));
    return invalid.length === 0;
  }

  focus(): void {
    invoke(this, "focus");
  }

  blur(): void {
    invoke(this, "blur");
  }

  scrollIntoView(options?: boolean | ScrollIntoViewOptions): void {
    invoke(this, "scrollIntoView", scrollIntoViewOptions(options));
  }

  scrollTo(options?: ScrollToOptions | number, y?: number): void {
    const offset =
      typeof options === "number" ? { left: options, top: y } : options;
    invoke(this, "scrollTo", {
      x: offset?.left,
      y: offset?.top,
      animated: offset?.behavior === "smooth",
    });
  }

  scroll(options?: ScrollToOptions | number, y?: number): void {
    this.scrollTo(options, y);
  }

  getClientRects(): Array<DOMRectShim> {
    return spanRects.get(this)?.lines ?? [this.getBoundingClientRect()];
  }

  getBoundingClientRect(): DOMRectShim {
    const span = spanRects.get(this);
    if (span != null) return span.bounds;
    if (!tracked.has(this)) {
      tracked.add(this);
      invoke(this, "track");
    }
    const frame =
      typeof __nativeFrame === "function" ? __nativeFrame(this.nodeId) : [];
    const [x = 0, y = 0, width = 0, height = 0] = frame;
    return new DOMRectShim(x, y, width, height);
  }

  get children(): Array<ElementNode> {
    const found: Array<ElementNode> = [];
    for (let child = this.first; child != null; child = child.next)
      if (child.kind === "element") found.push(child);
    return found;
  }

  get childElementCount(): number {
    return this.children.length;
  }

  get firstElementChild(): ElementNode | null {
    for (let child = this.first; child != null; child = child.next)
      if (child.kind === "element") return child;
    return null;
  }

  get lastElementChild(): ElementNode | null {
    return this.children.at(-1) ?? null;
  }

  setAttribute(name: string, value: string): void {
    renderer.setAttribute(this, name, value);
  }

  removeAttribute(name: string): void {
    renderer.removeAttribute(this, name);
  }

  toggleAttribute(name: string, isForced?: boolean): boolean {
    const isOn = isForced ?? !this.hasAttribute(name);
    if (isOn) this.setAttribute(name, "");
    else this.removeAttribute(name);
    return isOn;
  }

  get length(): number {
    return this.elements.length;
  }

  get action(): string {
    return textOf(this, "action");
  }

  get method(): string {
    return textOf(this, "method").toLowerCase() === "post" ? "post" : "get";
  }

  get noValidate(): boolean {
    return isOn(effective(this, "novalidate"));
  }

  reportValidity(): boolean {
    const invalid = this.#invalidControls();
    const shown: Array<ElementNode> = [];
    for (const control of invalid)
      if (control.dispatchEvent(new EventShim("invalid", { cancelable: true })))
        shown.push(control);
    shown[0]?.focus();
    return invalid.length === 0;
  }

  requestSubmit(submitter?: unknown): void {
    const sender = submitterNode(this, submitter);
    const isUnchecked =
      this.noValidate ||
      (sender != null && isOn(effective(sender, "formnovalidate")));
    if (!isUnchecked && !this.reportValidity()) return;
    this.dispatchEvent(
      new SubmitEventShim("submit", {
        bubbles: true,
        cancelable: true,
        submitter: sender,
      }),
    );
  }

  reset(): void {
    this.dispatchEvent(
      new EventShim("reset", { bubbles: true, cancelable: true }),
    );
  }

  click(): void {
    if (isDisabledControl(this)) return;
    const type = typeOf(this);
    const isToggled = isCheckable(this);
    const changed = isToggled ? this.#toggle(type === "radio") : [];
    const isActivated = this.dispatchEvent(
      new PointerEventShim("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
    if (isToggled) {
      this.#settleToggle(changed, isActivated);
      return;
    }
    if (isActivated && isFileInput(this)) {
      invoke(this, "showPicker");
      return;
    }
    const form = isActivated ? this.form : null;
    if (form == null) return;
    if (isSubmitButton(this)) form.requestSubmit(this);
    else if (type === "reset" && isButton(this)) form.reset();
  }
}

type RadioNodeListFacade = Array<ElementNode> & { readonly value: string };

function radioNodeList(controls: Array<ElementNode>): RadioNodeListFacade {
  return Object.defineProperty([...controls], "value", {
    get: () => {
      const checked = controls.find(
        (control) => control.type === "radio" && control.checked,
      );
      return checked == null ? "" : String(checked.value);
    },
  }) as RadioNodeListFacade;
}

function submitterNode(
  form: ElementNode,
  submitter: unknown,
): ElementNode | null {
  if (submitter == null) return null;
  const node = submitter instanceof ElementNode ? submitter : null;
  if (node == null || !isSubmitButton(node))
    throw new TypeError("The FormData submitter isn't a submit button");
  if (!isDescendant(node, form))
    throw new DOMExceptionShim(
      "The FormData submitter isn't in this form",
      "NotFoundError",
    );
  return node;
}

function controlEntries(node: ElementNode): Array<[string, string | FileShim]> {
  const { name, type } = node;
  if (type === "image") {
    const prefix = name === "" ? "" : `${name}.`;
    return [
      [`${prefix}x`, "0"],
      [`${prefix}y`, "0"],
    ];
  }
  if (name === "" || (isCheckable(node) && !node.checked)) return [];
  if (node.localName === "select")
    return node.selectedOptions.map((option) => [name, String(option.value)]);
  if (type === "file") {
    const files = [...filesOf(node)];
    return files.length === 0
      ? [[name, new FileShim([], "", { type: "application/octet-stream" })]]
      : files.map((file) => [name, file]);
  }
  return [[name, String(node.value)]];
}

function warnOnGaps(): void {
  const base = Reflect.getPrototypeOf(ElementNode.prototype);
  const warn = (handle: unknown, name: string): void => {
    if (!Object.hasOwn(handleGaps, name) || !(handle instanceof ElementNode))
      return;
    const member =
      Reflect.get(handleGaps, name) === "method" ? `${name}()` : name;
    const element = `<${handle.tag}>`;
    warnOnce(
      `handle ${element} ${member}`,
      `Svelte Native doesn't implement ${member} on the ${element} handle from bind:this, so the handle returns undefined for it, as in production builds.`,
      { element: handle.tag },
    );
  };
  Object.setPrototypeOf(
    ElementNode.prototype,
    new Proxy(Object.create(base) as object, {
      get(target, key, receiver) {
        if (typeof key === "string" && !Reflect.has(target, key))
          warn(receiver, key);
        return Reflect.get(target, key, receiver) as unknown;
      },
      set(target, key, value, receiver) {
        if (typeof key === "string" && !Reflect.has(target, key))
          warn(receiver, key);
        return Reflect.set(target, key, value, receiver);
      },
    }),
  );
}

if (isDevelopment) warnOnGaps();

class DOMRectShim {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;

  constructor(x: number, y: number, width: number, height: number) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  get left(): number {
    return Math.min(this.x, this.x + this.width);
  }

  get top(): number {
    return Math.min(this.y, this.y + this.height);
  }

  get right(): number {
    return Math.max(this.x, this.x + this.width);
  }

  get bottom(): number {
    return Math.max(this.y, this.y + this.height);
  }

  toJSON(): Record<string, number> {
    const { x, y, width, height, top, right, bottom, left } = this;
    return { x, y, width, height, top, right, bottom, left };
  }
}

const blockAnchors: Record<string, string> = {
  start: "top",
  center: "center",
  end: "bottom",
};
const inlineAnchors: Record<string, string> = {
  start: "leading",
  center: "center",
  end: "trailing",
};

function scrollIntoViewOptions(
  options: boolean | ScrollIntoViewOptions = true,
): Record<string, unknown> {
  const {
    block = "start",
    inline = "nearest",
    behavior,
  } = typeof options === "boolean"
    ? { block: options ? "start" : "end" }
    : options;
  const vertical = blockAnchors[block];
  const horizontal = inlineAnchors[inline];
  const anchor =
    horizontal == null || horizontal === "center"
      ? (vertical ?? horizontal)
      : vertical == null || vertical === "center"
        ? horizontal
        : `${vertical}${horizontal[0]?.toUpperCase() ?? ""}${horizontal.slice(1)}`;
  return { anchor, animated: behavior === "smooth" };
}

export function motionTarget(
  node: unknown,
): {
  handle: object;
  dispatch: (type: string) => void;
  get: (name: string) => unknown;
  set: (name: string, value: unknown) => void;
} | null {
  if (!isElement(node)) return null;
  return {
    handle: node,
    dispatch: (type) => {
      node.dispatchEvent(new CustomEventShim(type));
    },
    get: (name) => node.attrs?.[name],
    set: (name, value) => {
      if (value == null) renderer.removeAttribute(node, name);
      else renderer.setAttribute(node, name, value);
    },
  };
}

export function handleOf(id: number): object | undefined {
  const pending: Array<FragmentNode | ChildNode> = [];
  for (const { target } of mounted.values()) pending.push(target);
  let node = pending.pop();
  while (node != null) {
    if (node.kind === "element" && node.nodeId === id) return node;
    if (node.kind === "element" || node.kind === "fragment")
      for (let child = node.first; child != null; child = child.next)
        pending.push(child);
    node = pending.pop();
  }
  return undefined;
}

function keyboardEvent(type: string, payload: unknown): EventShim {
  const press =
    typeof payload === "object" && payload != null
      ? (payload as Partial<Record<string, unknown>>)
      : {};
  const name = typeof press.key === "string" ? press.key : "";
  const characters =
    typeof press.characters === "string" ? press.characters : "";
  const modifiers: Array<unknown> = Array.isArray(press.modifiers)
    ? press.modifiers
    : [];
  return new KeyboardEventShim(type, {
    cancelable: true,
    key: domKeys[name] ?? (characters === "" ? name : characters),
    repeat: press.phase === "repeat",
    metaKey: modifiers.includes("cmd"),
    shiftKey: modifiers.includes("shift"),
    altKey: modifiers.includes("option"),
    ctrlKey: modifiers.includes("ctrl"),
  });
}

function positionOf(
  location: unknown,
  payload: unknown,
): { clientX: number; clientY: number; offsetX: number; offsetY: number } {
  const client = fieldOf(payload, "client") ?? location;
  return {
    clientX: numberIn(client, "x"),
    clientY: numberIn(client, "y"),
    offsetX: numberIn(location, "x"),
    offsetY: numberIn(location, "y"),
  };
}

function dragEvent(
  type: string,
  init: EventInit,
  payload: unknown,
): DragEventShim {
  const dataTransfer = fieldOf(payload, "dataTransfer");
  return new DragEventShim(type, {
    ...init,
    ...positionOf(fieldOf(payload, "location"), payload),
    dataTransfer:
      dataTransfer instanceof DataTransferShim ? dataTransfer : null,
  });
}

function pointerEvent(
  type: string,
  init: EventInit,
  payload: unknown,
): PointerEventShim {
  const isTouch = dispatchState.gesture === "pointer";
  return new PointerEventShim(type, {
    ...init,
    ...positionOf(fieldOf(payload, "location"), payload),
    buttons:
      isTouch && type !== "pointerup" && type !== "pointercancel" ? 1 : 0,
    isPrimary: true,
    pointerType: isTouch ? "touch" : "mouse",
  });
}

function createEvent(
  element: ElementNode,
  type: string,
  payload: unknown,
  isCancelable: boolean,
): EventShim {
  const init = { bubbles: bubblingEvents.has(type), cancelable: isCancelable };
  switch (type) {
    case "click": {
      return new PointerEventShim(type, {
        ...init,
        detail: Number(effective(element, "ios:tap-count") ?? 1),
        ...positionOf(payload, payload),
        isPrimary: true,
        pointerType: "touch",
      });
    }
    case "dragenter":
    case "dragleave":
    case "dragover":
    case "dragstart":
    case "drop": {
      return dragEvent(type, init, payload);
    }
    case "pointercancel":
    case "pointerdown":
    case "pointerenter":
    case "pointerleave":
    case "pointermove":
    case "pointerup": {
      return pointerEvent(type, init, payload);
    }
    case "focus":
    case "blur": {
      return new FocusEventShim(type, init);
    }
    case "gesturechange":
    case "gestureend":
    case "gesturestart": {
      return new GestureEventShim(type, {
        ...init,
        scale: numberIn(payload, "scale"),
        rotation: numberIn(payload, "rotation"),
      });
    }
    case "input": {
      return isTextControl(element)
        ? new InputEventShim(type, init)
        : new EventShim(type, init);
    }
    case "keydown": {
      return keyboardEvent(type, payload);
    }
    case "submit": {
      return new SubmitEventShim(type, {
        ...init,
        bubbles: element.localName === "form",
      });
    }
    case "toggle": {
      return new ToggleEventShim(type, {
        newState: payload === true ? "open" : "closed",
        oldState: payload === true ? "closed" : "open",
      });
    }
    case "error": {
      return new ErrorEventShim(type, {
        message: typeof payload === "string" ? payload : "",
      });
    }
    default: {
      return new EventShim(type, init);
    }
  }
}

function invokeListeners(
  node: ElementNode,
  event: EventShim,
  phase: number,
  isCapture: boolean,
  request: number | undefined,
  results: Array<unknown>,
): void {
  if (event.cancelBubble) return;
  const matching = (node.listeners ?? []).filter(
    (listener) =>
      !listener.binding &&
      listener.type === event.type &&
      listener.capture === isCapture,
  );
  event.currentTarget = node;
  event.eventPhase = phase;
  for (const listener of matching) {
    if (node.listeners?.includes(listener) !== true) continue;
    if (listener.once)
      unlisten(node, listener.type, listener.handler, listener.capture);
    call(listener.handler, event, request, results, node);
    if (isImmediatelyStopped(event)) return;
  }
}

function propagate(
  target: ElementNode,
  event: EventShim,
  request: number | undefined,
  results: Array<unknown>,
): void {
  const path = [target];
  const { gesture } = dispatchState;
  dispatchState.gesture = null;
  for (
    let node: ParentNode | null = target.parent;
    node != null && isElement(node);
    node = node.parent
  )
    if (
      isHTML(node.localName) &&
      (gesture == null || !hasOwnGesture(node, gesture))
    )
      path.push(node);
  event.target = target;
  setEventPath(event, path);
  for (let index = path.length - 1; index > 0; index--)
    invokeListeners(
      path[index] ?? target,
      event,
      EventShim.CAPTURING_PHASE,
      true,
      request,
      results,
    );
  invokeListeners(target, event, EventShim.AT_TARGET, true, request, results);
  invokeListeners(target, event, EventShim.AT_TARGET, false, request, results);
  if (event.bubbles)
    for (const node of path.slice(1))
      invokeListeners(
        node,
        event,
        EventShim.BUBBLING_PHASE,
        false,
        request,
        results,
      );
  event.currentTarget = null;
  event.eventPhase = EventShim.NONE;
  setEventPath(event, null);
}

function dispatchCustomEvent(
  element: ElementNode,
  type: string,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const results: Array<unknown> = [];
  const listeners = element.listeners ?? [];
  for (const { binding, handler, type: listened } of listeners)
    if (binding && listened === type) call(handler, payload, request, results);
  const detail = type === "refresh" ? startTask(request) : payload;
  const event = trust(
    new CustomEventShim(type, {
      detail,
      cancelable: cancelableEvents.has(type),
    }),
  );
  propagate(element, event, request, results);
  if (event.defaultPrevented) dispatchState.isCanceled = true;
  return results;
}

function dispatchEvent(
  element: ElementNode,
  type: string,
  payload: unknown,
  request: number | undefined,
  isCancelable = cancelableEvents.has(type),
): Array<unknown> {
  updateLive(element, type, payload);
  const results: Array<unknown> = [];
  const bindings = (element.listeners ?? []).filter(
    (listener) => listener.binding && listener.type === type,
  );
  for (const { handler } of bindings) call(handler, payload, request, results);
  if (type === "click" && isDisabledControl(element)) return results;
  const event = trust(createEvent(element, type, payload, isCancelable));
  propagate(element, event, request, results);
  if (type === "focus" || type === "blur")
    propagate(
      element,
      trust(
        new FocusEventShim(type === "focus" ? "focusin" : "focusout", {
          bubbles: true,
        }),
      ),
      request,
      results,
    );
  if (event.defaultPrevented) dispatchState.isCanceled = true;
  else if (type === "click") followLink(element);
  return results;
}

function openDialog(element: ElementNode): void {
  if (isOn(liveOf(element, "open"))) return;
  renderer.setAttribute(element, "open", true);
  dispatchEvent(element, "toggle", true, undefined);
}

function closeDialog(
  element: ElementNode,
  returnValue?: string,
): Array<unknown> {
  if (!isOn(liveOf(element, "open"))) return [];
  if (returnValue != null) returnValues.set(element, returnValue);
  renderer.setAttribute(element, "open", false);
  return [
    ...dispatchEvent(element, "toggle", false, undefined),
    ...dispatchEvent(element, "close", null, undefined),
  ];
}

function requestDialogClose(
  element: ElementNode,
  returnValue?: string,
  isCancelable = true,
): Array<unknown> {
  if (!isOn(liveOf(element, "open"))) return [];
  const results = dispatchEvent(
    element,
    "cancel",
    null,
    undefined,
    isCancelable,
  );
  return dispatchState.isCanceled
    ? results
    : [...results, ...closeDialog(element, returnValue)];
}

function fieldOf(value: unknown, key: string): unknown {
  return typeof value === "object" && value != null
    ? Reflect.get(value, key)
    : undefined;
}

function numberIn(value: unknown, key: string): number {
  const found = fieldOf(value, key);
  return typeof found === "number" ? found : 0;
}

function rectOf(value: unknown): DOMRectShim {
  return new DOMRectShim(
    numberIn(value, "x"),
    numberIn(value, "y"),
    numberIn(value, "width"),
    numberIn(value, "height"),
  );
}

function keepSpanRects(element: ElementNode, payload: unknown): void {
  const rects = fieldOf(payload, "rects");
  if (Array.isArray(rects))
    spanRects.set(element, {
      bounds: rectOf(fieldOf(payload, "rect")),
      lines: rects.map((rect: unknown) => rectOf(rect)),
    });
}

const hoverEvents: Readonly<Record<string, ReadonlyArray<string>>> = {
  enter: ["pointerenter", "pointermove"],
  exit: ["pointerleave"],
  move: ["pointermove"],
};

function deliverDropTarget(
  element: ElementNode,
  isTargeted: boolean,
  request: number | undefined,
): Array<unknown> {
  const dataTransfer = new DataTransferShim();
  const types = isTargeted ? ["dragenter", "dragover"] : ["dragleave"];
  const results: Array<unknown> = [];
  for (const type of types) {
    dispatchState.gesture = "droptargetchange";
    results.push(...dispatchEvent(element, type, { dataTransfer }, request));
  }
  return results;
}

function formatsOf(item: unknown): Record<string, string> {
  const formats: Record<string, string> = {};
  if (typeof item !== "object" || item == null) return formats;
  const entries = Object.entries(item);
  for (const [format, data] of entries)
    if (typeof data === "string") formats[format] = data;
  return formats;
}

function deliverDrop(
  element: ElementNode,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const dropped: unknown = fieldOf(payload, "items");
  const items = Array.isArray(dropped)
    ? dropped.map((item: unknown) => formatsOf(item))
    : [];
  dispatchState.gesture = "drop";
  return dispatchEvent(
    element,
    "drop",
    {
      dataTransfer: new DataTransferShim(items),
      location: fieldOf(payload, "location"),
    },
    request,
  );
}

function deliverPointer(
  element: ElementNode,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const phase = fieldOf(payload, "phase");
  if (typeof phase !== "string") return [];
  dispatchState.gesture = "pointer";
  return dispatchEvent(element, `pointer${phase}`, payload, request);
}

type IntersectionReport = {
  ratio: number;
  intersecting: boolean;
  rect: DOMRectShim;
  intersection: DOMRectShim;
  root: DOMRectShim | null;
};

const intersections = new WeakMap<
  ElementNode,
  Map<string, IntersectionReport>
>();
const intersectionObservers = new WeakMap<
  ElementNode,
  Set<IntersectionObserverShim>
>();

function observedNode(target: unknown): ElementNode {
  if (isElement(target)) return target;
  throw new TypeError("IntersectionObserver can only observe an element.");
}

function marginsOf(rootMargin: string): Array<[number, boolean]> {
  const sides: Array<[number, boolean]> = [];
  for (const part of rootMargin.trim().split(/\s+/)) {
    const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/.exec(part);
    if (match == null && part !== "0")
      throw new SyntaxError(
        `rootMargin "${rootMargin}" must be one to four lengths in px or %.`,
      );
    sides.push([Number(match?.[1] ?? 0), match?.[2] === "%"]);
  }
  if (sides.length === 0 || sides.length > 4)
    throw new SyntaxError(
      `rootMargin "${rootMargin}" must be one to four lengths in px or %.`,
    );
  const [top, right = top, bottom = top, left = right] = sides;
  return [top, right, bottom, left].map((side) => side ?? [0, false]);
}

function updateIntersection(element: ElementNode): void {
  const seen = new Set<string>();
  const configs: Array<unknown> = [];
  const observers = intersectionObservers.get(element) ?? [];
  for (const observer of observers) {
    if (seen.has(observer.config)) continue;
    seen.add(observer.config);
    configs.push(JSON.parse(observer.config));
  }
  if (configs.length > 0) {
    index(element);
    setOwnAttribute(element, "intersection", configs);
  } else {
    deleteOwnAttribute(element, "intersection");
    intersections.delete(element);
  }
  changeAttribute(element, "intersection");
}

class IntersectionObserverShim {
  readonly #callback: (
    entries: Array<object>,
    observer: IntersectionObserverShim,
  ) => void;
  readonly #targets = new Map<ElementNode, { target: unknown; key?: number }>();
  #records: Array<object> = [];
  #isScheduled = false;
  readonly root: unknown;
  readonly rootMargin: string;
  readonly scrollMargin = "0px 0px 0px 0px";
  readonly thresholds: ReadonlyArray<number>;
  readonly config: string;

  constructor(
    callback: (
      entries: Array<object>,
      observer: IntersectionObserverShim,
    ) => void,
    options: {
      root?: unknown;
      rootMargin?: string;
      threshold?: number | Array<number>;
    } = {},
  ) {
    const threshold = options.threshold ?? 0;
    const values = Array.isArray(threshold) ? threshold : [threshold];
    for (const value of values)
      if (!(value >= 0 && value <= 1))
        throw new RangeError("Threshold values must be between 0 and 1.");
    this.thresholds = Object.freeze(
      [...new Set(values.length > 0 ? values : [0])].toSorted((a, b) => a - b),
    );
    const margin = marginsOf(options.rootMargin ?? "0px");
    this.rootMargin = margin
      .map(([value, isPercent]) => `${value}${isPercent ? "%" : "px"}`)
      .join(" ");
    this.root = options.root ?? null;
    if (isDevelopment && this.root != null)
      console.warn(
        "IntersectionObserver measures against the nearest scrolling div or sn-list around each target, so its root option has no effect.",
      );
    this.config = JSON.stringify({ thresholds: this.thresholds, margin });
    this.#callback = callback;
  }

  observe(target: unknown): void {
    const element = observedNode(target);
    if (this.#targets.has(element)) return;
    this.#targets.set(element, { target });
    const observers = intersectionObservers.get(element) ?? new Set();
    observers.add(this);
    intersectionObservers.set(element, observers);
    updateIntersection(element);
    const known = intersections.get(element)?.get(this.config);
    if (known != null) this.notice(element, known);
  }

  unobserve(target: unknown): void {
    const element = observedNode(target);
    if (!this.#targets.delete(element)) return;
    intersectionObservers.get(element)?.delete(this);
    updateIntersection(element);
  }

  disconnect(): void {
    for (const element of this.#targets.keys()) this.unobserve(element);
  }

  takeRecords(): Array<object> {
    const records = this.#records;
    this.#records = [];
    return records;
  }

  notice(element: ElementNode, intersection: IntersectionReport): void {
    const observed = this.#targets.get(element);
    if (observed == null) return;
    const key = intersection.intersecting
      ? this.thresholds.filter((value) => value <= intersection.ratio).length
      : -1;
    if (observed.key === key) return;
    observed.key = key;
    this.#records.push({
      target: observed.target,
      time: performance.now(),
      isIntersecting: intersection.intersecting,
      intersectionRatio: intersection.ratio,
      boundingClientRect: intersection.rect,
      intersectionRect: intersection.intersection,
      rootBounds: intersection.root,
    });
    if (this.#isScheduled) return;
    this.#isScheduled = true;
    setTimeout(() => {
      this.#isScheduled = false;
      const records = this.takeRecords();
      if (records.length === 0) return;
      try {
        this.#callback(records, this);
      } catch (error) {
        report(error);
      }
    }, 0);
  }
}

Object.defineProperty(globalThis, "IntersectionObserver", {
  value: IntersectionObserverShim,
  configurable: true,
  writable: true,
});

function deliverIntersection(
  element: ElementNode,
  payload: unknown,
): Array<unknown> {
  const sent = element.attrs?.intersection;
  const configs = fieldOf(payload, "configs");
  if (!Array.isArray(sent) || !Array.isArray(configs)) return [];
  const rect = rectOf(fieldOf(payload, "rect"));
  const reports = new Map<string, IntersectionReport>();
  for (const [index, config] of sent.entries()) {
    const measured: unknown = configs[index];
    const root = fieldOf(measured, "root");
    reports.set(JSON.stringify(config), {
      ratio: numberIn(measured, "ratio"),
      intersecting: fieldOf(measured, "intersecting") === true,
      rect,
      intersection: rectOf(fieldOf(measured, "intersection")),
      root: root == null ? null : rectOf(root),
    });
  }
  intersections.set(element, reports);
  const observers = intersectionObservers.get(element) ?? [];
  for (const observer of observers) {
    const found = reports.get(observer.config);
    if (found != null) observer.notice(element, found);
  }
  return [];
}

function deliverScrollPhase(
  element: ElementNode,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const results = dispatchCustomEvent(
    element,
    "snscrollphase",
    payload,
    request,
  );
  if (fieldOf(payload, "phase") === "idle")
    results.push(...dispatchEvent(element, "scrollend", null, request));
  return results;
}

const pinching = new WeakSet<ElementNode>();

function deliverPinch(
  element: ElementNode,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const types: Array<string> = [];
  if (!pinching.has(element)) {
    pinching.add(element);
    types.push("gesturestart");
  }
  if (fieldOf(payload, "phase") === "ended") {
    pinching.delete(element);
    types.push("gestureend");
  } else types.push("gesturechange");
  const results: Array<unknown> = [];
  for (const type of types) {
    dispatchState.gesture = "pinch";
    results.push(...dispatchEvent(element, type, payload, request));
  }
  return results;
}

function deliverHover(
  element: ElementNode,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  keepSpanRects(element, payload);
  const results: Array<unknown> = [];
  const types = hoverEvents[String(fieldOf(payload, "phase"))] ?? [];
  for (const type of types) {
    dispatchState.gesture = "hover";
    results.push(...dispatchEvent(element, type, payload, request));
  }
  return results;
}

const hostDeliveries: Readonly<
  Record<
    string,
    (
      element: ElementNode,
      payload: unknown,
      request: number | undefined,
    ) => Array<unknown>
  >
> = {
  pointer: deliverPointer,
  drop: deliverDrop,
  droptargetchange: (element, payload, request) =>
    deliverDropTarget(element, payload === true, request),
  hover: deliverHover,
  intersection: deliverIntersection,
  pinch: deliverPinch,
  scrollphase: deliverScrollPhase,
  keypress: (element, payload, request) =>
    dispatchEvent(element, "keydown", payload, request),
  tap: (element, payload, request) => {
    keepSpanRects(element, payload);
    dispatchState.gesture = "tap";
    return dispatchEvent(element, "click", payload, request);
  },
};

function deliver(
  element: ElementNode,
  type: string,
  payload: unknown,
  request: number | undefined,
): Array<unknown> {
  const host = isNative(element.localName) ? undefined : hostDeliveries[type];
  if (host != null) return host(element, payload, request);
  if (type === "cancel" && element.localName === "dialog")
    return requestDialogClose(
      element,
      undefined,
      isOn(effective(element, "confirmdismiss")),
    );
  if (type === "close" && element.localName === "dialog")
    return closeDialog(element);
  return isDOMEvent(element, type)
    ? dispatchEvent(element, type, payload, request)
    : dispatchCustomEvent(element, type, payload, request);
}

globalThis.__svelteDragStart = (id) => {
  dispatchState.isCanceled = false;
  const found = elements.get(id)?.deref();
  if (found?.state !== State.Native) return null;
  const dataTransfer = new DataTransferShim();
  dispatchEvent(found, "dragstart", { dataTransfer }, undefined);
  return dragData(dataTransfer);
};

function dragData(dataTransfer: DataTransferShim): string | null {
  return dispatchState.isCanceled ? null : JSON.stringify(dataTransfer);
}

globalThis.__svelteDispatch = (id, type, sent, request) => {
  dispatchState.isCanceled = false;
  if (didDispatchWithoutElement(id, type, sent)) return false;
  const found = elements.get(id)?.deref();
  const element = found?.state === State.Native ? found : undefined;
  const payload = dispatched(element, type, sent);
  if (type === "badinput") {
    if (element != null)
      lives.set(element, { ...lives.get(element), badInput: payload === true });
    return false;
  }
  if (type === "resize" && element != null && containerName(element) != null)
    containerResized(element, payload);
  const results =
    element == null ? [] : deliver(element, type, payload, request);
  if (request != null) {
    if (element == null || results.length === 0)
      __nativeInvoke(id, "settled", JSON.stringify({ request }));
    else awaitHandlers(element, request, results);
  }
  if (element != null) resendControlled(element, type);
  return dispatchState.isCanceled;
};

function dispatched(
  element: ElementNode | undefined,
  type: string,
  sent: unknown,
): unknown {
  const isFiles =
    element != null &&
    isFileInput(element) &&
    (type === "input" || type === "change");
  return isFiles && Array.isArray(sent)
    ? new FileListShim(sent as Array<FileShim>)
    : sent;
}

function resendControlled(element: ElementNode, type: string): void {
  const isFiles =
    isFileInput(element) && (type === "input" || type === "change");
  const name = isFiles
    ? "files"
    : (controlledAttributes.get(element.localName)?.[type] ??
      sharedControlledAttributes[type] ??
      (type === "input" || type === "change" ? "value" : undefined));
  if (
    name == null ||
    element.listeners?.some((listener) => listener.type === type) !== true ||
    !(name === "checked" || hasOwnAttribute(element, name))
  )
    return;

  changeAttribute(element, name);
  forgetLive(element, name);
}

type Mounted = {
  instance: Record<string, unknown>;
  target: FragmentNode;
  props: SvelteMap<string, unknown>;
  actions: Set<string>;
};

const components = new Map<string, Component<never>>();

function reactiveProps(
  values: SvelteMap<string, unknown>,
): Record<string, unknown> {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === "string" ? values.get(key) : undefined),
      has: (_, key) => typeof key === "string" && values.has(key),
      ownKeys: () => {
        const keys: Array<string> = [];
        for (const key of values.keys()) keys.push(key);
        return keys;
      },
      getOwnPropertyDescriptor: (_, key) =>
        typeof key === "string" && values.has(key)
          ? { enumerable: true, configurable: true, value: values.get(key) }
          : undefined,
    },
  );
}

function update(entry: Mounted, values: Record<string, unknown>): void {
  for (const key of entry.props.keys()) {
    if (!entry.actions.has(key) && !Object.hasOwn(values, key)) {
      entry.props.delete(key);
    }
  }
  for (const [key, value] of Object.entries(values)) {
    if (!entry.actions.has(key)) entry.props.set(key, value);
  }
}

globalThis.__svelteMount = (mountId, name, json) => {
  const component = components.get(name);
  if (component == null) {
    throw new Error(`No component named "${name}". Pass it to mountApp().`);
  }
  const {
    props: values,
    actions,
    hydrate: hydrated,
  } = JSON.parse(json) as {
    props: Record<string, unknown>;
    actions: Array<string>;
    hydrate?: number;
  };
  const root = Number.isSafeInteger(hydrated) ? hydrated : undefined;
  if (root != null && root > scheduler.nextId) scheduler.nextId = root;
  const entry: Mounted = {
    instance: {},
    target: renderer.createFragment(),
    props: new SvelteMap<string, unknown>(),
    actions: new Set(),
  };
  setActions(mountId, entry, actions);
  update(entry, values);
  const hosted =
    typeof __nativeProtocol === "undefined" ? protocol : __nativeProtocol;
  if (root == null || hosted !== protocol) {
    entry.target.state = State.Native;
    send(opcodes.root, entry.target.nodeId, protocol, mountId);
  }
  if (hosted !== protocol) {
    console.warn(
      `This bundle uses bridge protocol ${protocol}, but the app's SvelteNative package uses protocol ${hosted}. Install the same release of @sveltenative/core from npm and SvelteNative from Swift Package Manager, then rebuild the bundle.`,
    );
    return;
  }
  entry.instance = mount(component as Component<Record<string, unknown>>, {
    target: entry.target,
    renderer,
    props: reactiveProps(entry.props),
  });
  mounted.set(mountId, entry);
  if (root != null)
    setTimeout(() => {
      hydrations.push({ mountId, entry });
      schedule();
    }, 0);
};

function setActions(
  mountId: number,
  entry: Mounted,
  names: Array<string>,
): void {
  const next = new Set(names);
  for (const name of entry.actions) {
    if (!next.has(name)) entry.props.delete(name);
  }
  for (const name of next) {
    if (entry.actions.has(name)) continue;
    entry.props.set(name, (payload: unknown) =>
      __nativeAction(mountId, name, JSON.stringify(payload ?? null, wire)),
    );
  }
  entry.actions = next;
}

globalThis.__svelteProps = (mountId, json, actions) => {
  const entry = mounted.get(mountId);
  if (entry == null) return;
  if (actions != null) {
    setActions(mountId, entry, JSON.parse(actions) as Array<string>);
  }
  update(entry, JSON.parse(json) as Record<string, unknown>);
};

globalThis.__svelteUnmount = (mountId) => {
  const entry = mounted.get(mountId);
  if (entry == null) return;
  mounted.delete(mountId);
  void unmount(entry.instance);
  send(opcodes.remove, entry.target.nodeId);
};

export function mountApp(
  app: Component<never> | Record<string, Component<never>>,
): void {
  if (typeof app === "function") components.set("default", app);
  else
    for (const [name, component] of Object.entries(app))
      components.set(name, component);
}

function textContentOf(node: ParentNode): string {
  let text = "";
  for (let child = node.first; child != null; child = child.next)
    text +=
      child.kind === "element"
        ? textContentOf(child)
        : child.kind === "text"
          ? child.data
          : "";
  return text;
}

function choicesOf(
  node: ParentNode,
  isDisabled = false,
): Array<{ option: ElementNode; isDisabled: boolean }> {
  const found: Array<{ option: ElementNode; isDisabled: boolean }> = [];
  for (let child = node.first; child != null; child = child.next) {
    if (child.kind !== "element") continue;
    const isChildDisabled = isDisabled || isOn(child.attrs?.disabled);
    if (child.localName === "option")
      found.push({ option: child, isDisabled: isChildDisabled });
    else if (child.localName === "optgroup")
      found.push(...choicesOf(child, isChildDisabled));
  }
  return found;
}

function defaultChoice(select: ElementNode): unknown {
  const choices = choicesOf(select);
  const chosen =
    choices.findLast(({ option }) => isOn(option.attrs?.selected)) ??
    choices.find(({ isDisabled }) => !isDisabled);
  if (chosen == null) return null;
  const { option } = chosen;
  return hasOwnAttribute(option, "value")
    ? option.attrs?.value
    : textContentOf(option).trim().replaceAll(/\s+/g, " ");
}

const settled = new WeakSet<ElementNode>();

function settleSelect(
  element: ElementNode,
  get: () => unknown,
  set: (value: unknown) => void,
): void {
  if (settled.has(element)) return;
  settled.add(element);
  afterMount(() => {
    if (hasOwnAttribute(element, "value") || isOn(element.attrs?.multiple))
      return;
    const value = get();
    if (value === undefined) set(defaultChoice(element));
    else if (value === null) renderer.setAttribute(element, "value", "");
  });
}

export default renderer;
