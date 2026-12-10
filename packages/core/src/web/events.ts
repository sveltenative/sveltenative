import { idl, illegal, slotted } from "./idl.ts";

export const EVENT_PARENT = Symbol("eventParent");
export const EVENT_OWNER = Symbol("eventOwner");
export const LISTENER_CHANGED = Symbol("listenerChanged");

const CODES: Record<string, number> = {
  IndexSizeError: 1,
  HierarchyRequestError: 3,
  WrongDocumentError: 4,
  InvalidCharacterError: 5,
  NoModificationAllowedError: 7,
  NotFoundError: 8,
  NotSupportedError: 9,
  InvalidStateError: 11,
  SyntaxError: 12,
  InvalidModificationError: 13,
  NamespaceError: 14,
  InvalidAccessError: 15,
  TypeMismatchError: 17,
  SecurityError: 18,
  NetworkError: 19,
  AbortError: 20,
  URLMismatchError: 21,
  QuotaExceededError: 22,
  TimeoutError: 23,
  InvalidNodeTypeError: 24,
  DataCloneError: 25,
};

const LEGACY_CODES = {
  INDEX_SIZE_ERR: 1,
  DOMSTRING_SIZE_ERR: 2,
  HIERARCHY_REQUEST_ERR: 3,
  WRONG_DOCUMENT_ERR: 4,
  INVALID_CHARACTER_ERR: 5,
  NO_DATA_ALLOWED_ERR: 6,
  NO_MODIFICATION_ALLOWED_ERR: 7,
  NOT_FOUND_ERR: 8,
  NOT_SUPPORTED_ERR: 9,
  INUSE_ATTRIBUTE_ERR: 10,
  INVALID_STATE_ERR: 11,
  SYNTAX_ERR: 12,
  INVALID_MODIFICATION_ERR: 13,
  NAMESPACE_ERR: 14,
  INVALID_ACCESS_ERR: 15,
  VALIDATION_ERR: 16,
  TYPE_MISMATCH_ERR: 17,
  SECURITY_ERR: 18,
  NETWORK_ERR: 19,
  ABORT_ERR: 20,
  URL_MISMATCH_ERR: 21,
  QUOTA_EXCEEDED_ERR: 22,
  TIMEOUT_ERR: 23,
  INVALID_NODE_TYPE_ERR: 24,
  DATA_CLONE_ERR: 25,
};

const exceptions = slotted<{ message: string; name: string }>();

const captureStack = Reflect.get(Error, "captureStackTrace") as
  | ((target: object, constructor: unknown) => void)
  | undefined;

export class DOMException {
  declare readonly stack?: string;

  constructor(message: unknown = "", name: unknown = "Error") {
    exceptions.slots.set(this, {
      message: String(message),
      name: String(name),
    });
    captureStack?.(this, DOMException);
  }

  get code(): number {
    return CODES[exceptions.slot(this).name] ?? 0;
  }

  get name(): string {
    return exceptions.slot(this).name;
  }

  get message(): string {
    return exceptions.slot(this).message;
  }
}

Object.setPrototypeOf(DOMException.prototype, Error.prototype);
idl(DOMException, LEGACY_CODES);

export function ConstructedDOMException(
  this: object | undefined,
  message: unknown = "",
  name: unknown = "Error",
): void {
  if (this === undefined)
    throw new TypeError(
      "Failed to construct 'DOMException': Please use the 'new' operator, this DOM object constructor cannot be called as a function.",
    );
  exceptions.slots.set(this, { message: String(message), name: String(name) });
}

Object.defineProperties(ConstructedDOMException, {
  name: { value: "DOMException" },
  length: { value: 0 },
  prototype: { value: DOMException.prototype, writable: false },
});
for (const [key, value] of Object.entries(LEGACY_CODES))
  Object.defineProperty(ConstructedDOMException, key, {
    value,
    enumerable: true,
  });
Object.defineProperty(DOMException.prototype, "constructor", {
  value: ConstructedDOMException,
  writable: true,
  configurable: true,
});

export type EventInit = {
  bubbles?: boolean;
  cancelable?: boolean;
  composed?: boolean;
};

const NONE = 0;
const CAPTURING_PHASE = 1;
const AT_TARGET = 2;
const BUBBLING_PHASE = 3;

export type Shadows = {
  retarget: (target: EventTarget, against: EventTarget) => EventTarget;
  isInScope: (target: EventTarget, parent: EventTarget) => boolean;
  isHidden: (target: EventTarget, from: EventTarget) => boolean;
};

const shadows: { current: Shadows | null } = { current: null };

export function setShadows(next: Shadows): void {
  shadows.current = next;
}

type EventSlot = {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  composed: boolean;
  timeStamp: number;
  isTrusted: boolean;
  target: object | null;
  owner: object | null;
  related: object | null;
  phase: number;
  isCanceled: boolean;
  isStopped: boolean;
  isImmediateStopped: boolean;
  isDispatching: boolean;
  isPassive: boolean;
  dispatchTarget: EventTarget | null;
  path: Array<EventTarget>;
  current: EventTarget | null;
};

const { slots: eventSlots, slot: eventSlot } = slotted<EventSlot>();

export { eventSlot };

export function trust(event: Event, isTrusted = true): void {
  eventSlot(event).isTrusted = isTrusted;
}

function isTrusted(this: Event): boolean {
  return eventSlot(this).isTrusted;
}

Object.defineProperty(isTrusted, "name", { value: "get isTrusted" });
const TRUSTED = { get: isTrusted, enumerable: true, configurable: false };

export class Event {
  declare static readonly NONE: number;
  declare static readonly CAPTURING_PHASE: number;
  declare static readonly AT_TARGET: number;
  declare static readonly BUBBLING_PHASE: number;
  declare readonly NONE: number;
  declare readonly CAPTURING_PHASE: number;
  declare readonly AT_TARGET: number;
  declare readonly BUBBLING_PHASE: number;
  declare readonly isTrusted: boolean;

  constructor(type: string, init: EventInit = {}) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'Event': 1 argument required, but only 0 present.",
      );
    eventSlots.set(this, {
      type,
      bubbles: init.bubbles ?? false,
      cancelable: init.cancelable ?? false,
      composed: init.composed ?? false,
      timeStamp: performance.now(),
      isTrusted: false,
      target: null,
      owner: null,
      related: null,
      phase: NONE,
      isCanceled: false,
      isStopped: false,
      isImmediateStopped: false,
      isDispatching: false,
      isPassive: false,
      dispatchTarget: null,
      path: [],
      current: null,
    });
    Object.defineProperty(this, "isTrusted", TRUSTED);
  }

  get type(): string {
    return eventSlot(this).type;
  }

  get target(): object | null {
    return eventSlot(this).target;
  }

  get currentTarget(): object | null {
    return eventSlot(this).owner;
  }

  get eventPhase(): number {
    return eventSlot(this).phase;
  }

  get bubbles(): boolean {
    return eventSlot(this).bubbles;
  }

  get cancelable(): boolean {
    return eventSlot(this).cancelable;
  }

  get defaultPrevented(): boolean {
    return eventSlot(this).isCanceled;
  }

  get composed(): boolean {
    return eventSlot(this).composed;
  }

  get timeStamp(): number {
    return eventSlot(this).timeStamp;
  }

  get srcElement(): object | null {
    return eventSlot(this).target;
  }

  get returnValue(): boolean {
    return !eventSlot(this).isCanceled;
  }

  set returnValue(value: boolean) {
    if (!value) this.preventDefault();
  }

  get cancelBubble(): boolean {
    return eventSlot(this).isStopped;
  }

  set cancelBubble(value: boolean) {
    if (value) eventSlot(this).isStopped = true;
  }

  composedPath(): Array<object> {
    const { current, isDispatching, path } = eventSlot(this);
    if (current == null || !isDispatching) return [];
    return path
      .filter((item) => shadows.current?.isHidden(item, current) !== true)
      .map((item) => item[EVENT_OWNER]());
  }

  initEvent(
    type: unknown,
    isBubbling: unknown = false,
    isCancelable: unknown = false,
  ): void {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to execute 'initEvent' on 'Event': 1 argument required, but only 0 present.",
      );
    const slot = eventSlot(this);
    if (slot.isDispatching) return;
    slot.type = String(type);
    slot.bubbles = Boolean(isBubbling);
    slot.cancelable = Boolean(isCancelable);
    slot.isTrusted = false;
    slot.isCanceled = false;
    slot.isStopped = false;
    slot.isImmediateStopped = false;
    slot.target = null;
  }

  preventDefault(): void {
    const slot = eventSlot(this);
    if (slot.cancelable && !slot.isPassive) slot.isCanceled = true;
  }

  stopImmediatePropagation(): void {
    const slot = eventSlot(this);
    slot.isStopped = true;
    slot.isImmediateStopped = true;
  }

  stopPropagation(): void {
    eventSlot(this).isStopped = true;
  }
}

idl(Event, { NONE, CAPTURING_PHASE, AT_TARGET, BUBBLING_PHASE });

type Callback =
  | ((event: Event) => void)
  | { handleEvent: (event: Event) => void };
type ListenerOptions = {
  once?: boolean;
  signal?: AbortSignal;
  capture?: boolean;
  passive?: boolean;
};
type Listener = {
  callback: Callback;
  once: boolean;
  capture: boolean;
  passive: boolean;
  isRemoved: boolean;
};

const registry = new WeakMap<object, Map<string, Array<Listener>>>();
const PASSIVE_BY_DEFAULT = new Set([
  "touchstart",
  "touchmove",
  "wheel",
  "mousewheel",
]);
const passiveRoots = new WeakSet<object>();

export function makePassiveByDefault(target: object): void {
  passiveRoots.add(target);
}

function listenersOf(target: object): Map<string, Array<Listener>> {
  let map = registry.get(target);
  if (map == null) {
    map = new Map();
    registry.set(target, map);
  }
  return map;
}

export function report(error: unknown): void {
  const handler: unknown = Reflect.get(globalThis, "reportError");
  if (typeof handler === "function") {
    Reflect.apply(handler, globalThis, [error]);
    return;
  }
  queueMicrotask(() => {
    throw error;
  });
}

export const listenerFailures = { count: 0 };

function call(callback: Callback, owner: object, event: Event): void {
  try {
    if (typeof callback === "function") callback.call(owner, event);
    else callback.handleEvent(event);
  } catch (error) {
    listenerFailures.count += 1;
    report(error);
  }
}

function isInPhase(listener: Listener, phase: number): boolean {
  if (listener.isRemoved) return false;
  if (phase === CAPTURING_PHASE) return listener.capture;
  return phase !== BUBBLING_PHASE || !listener.capture;
}

function invoke(
  target: EventTarget,
  event: Event,
  slot: EventSlot,
  phase: number,
): void {
  const list = registry.get(target)?.get(slot.type);
  if (list == null || list.length === 0) return;
  const owner = target[EVENT_OWNER]();
  slot.current = target;
  slot.owner = owner;
  for (const listener of list) {
    if (!isInPhase(listener, phase)) continue;
    if (listener.once)
      target.removeEventListener(slot.type, listener.callback, listener);
    slot.isPassive = listener.passive;
    call(listener.callback, owner, event);
    slot.isPassive = false;
    if (slot.isImmediateStopped) return;
  }
}

const HANDLERS = Symbol("event handlers");
const handlerValues = new WeakMap<object, Map<string, unknown>>();

export function withEventHandlers(
  type: { prototype: object },
  names: Array<string> = [],
): void {
  Object.defineProperty(type.prototype, HANDLERS, { value: true });
  for (const name of names)
    Object.defineProperty(type.prototype, `on${name}`, {
      get(this: object): unknown {
        return handlerValues.get(this)?.get(name) ?? null;
      },
      set(this: object, value: unknown) {
        let values = handlerValues.get(this);
        if (values == null) {
          values = new Map();
          handlerValues.set(this, values);
        }
        values.set(
          name,
          typeof value === "function" ||
            (typeof value === "object" && value != null)
            ? value
            : null,
        );
      },
      enumerable: true,
      configurable: true,
    });
}

function invokeHandler(
  target: EventTarget,
  event: Event,
  slot: EventSlot,
): void {
  if (Reflect.get(target, HANDLERS) !== true) return;
  const owner = target[EVENT_OWNER]();
  const handler: unknown = Reflect.get(owner, `on${slot.type}`);
  if (typeof handler !== "function" || slot.isImmediateStopped) return;
  slot.owner = owner;
  slot.current = target;
  if (owner !== globalThis || !(event instanceof ErrorEvent)) {
    call(handler as (event: Event) => void, owner, event);
    return;
  }
  const { message, filename, lineno, colno, error } = event;
  call(
    () => {
      const result: unknown = Reflect.apply(handler, owner, [
        message,
        filename,
        lineno,
        colno,
        error,
      ]);
      if (result === true) event.preventDefault();
    },
    owner,
    event,
  );
}

export class EventTarget {
  [EVENT_PARENT](_event: Event): EventTarget | null {
    return null;
  }

  [EVENT_OWNER](): object {
    return this;
  }

  addEventListener(
    type: string,
    callback: Callback | null | undefined,
    options: ListenerOptions | boolean = {},
  ): void {
    if (callback == null) return;
    const {
      once = false,
      signal,
      capture = false,
      passive = PASSIVE_BY_DEFAULT.has(type) && passiveRoots.has(this),
    } = typeof options === "boolean" ? { capture: options } : options;
    if (signal?.aborted === true) return;
    const listeners = listenersOf(this);
    const list = listeners.get(type) ?? [];
    if (
      list.some(
        (listener) =>
          listener.callback === callback && listener.capture === capture,
      )
    )
      return;
    list.push({ callback, once, capture, passive, isRemoved: false });
    listeners.set(type, list);
    signal?.addEventListener("abort", () => {
      this.removeEventListener(type, callback, { capture });
    });
    this[LISTENER_CHANGED](type, callback, capture, true);
  }

  [LISTENER_CHANGED](
    _type: string,
    _callback: Callback,
    _isCapture: boolean,
    _isAdded: boolean,
  ): void {}

  removeEventListener(
    type: string,
    callback: Callback | null | undefined,
    options: boolean | { capture?: boolean } = {},
  ): void {
    const isCapture =
      typeof options === "boolean" ? options : (options.capture ?? false);
    const listeners = registry.get(this);
    const list = listeners?.get(type);
    if (listeners == null || list == null) return;
    const removed = list.find(
      (listener) =>
        listener.callback === callback && listener.capture === isCapture,
    );
    if (removed == null) return;
    removed.isRemoved = true;
    listeners.set(
      type,
      list.filter((listener) => listener !== removed),
    );
    this[LISTENER_CHANGED](type, removed.callback, isCapture, false);
  }

  dispatchEvent(event: Event): boolean {
    if (!(event instanceof Event))
      throw new TypeError(
        "Failed to execute 'dispatchEvent' on 'EventTarget': parameter 1 is not of type 'Event'.",
      );
    const slot = eventSlot(event);
    if (slot.isDispatching)
      throw new DOMException(
        "Failed to execute 'dispatchEvent' on 'EventTarget': The event is already being dispatched.",
        "InvalidStateError",
      );
    slot.isTrusted = false;
    dispatch(this, event);
    return !slot.isCanceled;
  }
}

type Step = {
  item: EventTarget;
  target: EventTarget | null;
  related: EventTarget | null;
};

function relatedOf(slot: EventSlot): EventTarget | null {
  return slot.related instanceof EventTarget ? slot.related : null;
}

function eventPath(
  target: EventTarget,
  event: Event,
  related: EventTarget | null,
): Array<Step> {
  const shadow = shadows.current;
  const retarget = (against: EventTarget): EventTarget | null =>
    related == null || shadow == null
      ? related
      : shadow.retarget(related, against);
  const steps: Array<Step> = [];
  let current = target;
  const own = retarget(target);
  if (current !== own || target === related)
    steps.push({ item: target, target, related: own });
  let parent = target[EVENT_PARENT](event);
  while (parent != null) {
    const adjusted = retarget(parent);
    if (shadow == null || shadow.isInScope(current, parent))
      steps.push({ item: parent, target: null, related: adjusted });
    else if (parent === adjusted) break;
    else {
      current = parent;
      steps.push({ item: parent, target: parent, related: adjusted });
    }
    parent = parent[EVENT_PARENT](event);
  }
  return steps;
}

const ACTIVATION_LIFESPAN = 5000;
const ACTIVATION = Symbol.for("sveltenative.activation");

function activation(): { last: number; hasBeenActive: boolean } {
  const existing: unknown = Reflect.get(globalThis, ACTIVATION);
  if (existing != null)
    return existing as { last: number; hasBeenActive: boolean };
  const created = { last: -Infinity, hasBeenActive: false };
  Reflect.set(globalThis, ACTIVATION, created);
  return created;
}

function isActivating(event: Event, { isTrusted, type }: EventSlot): boolean {
  if (!isTrusted) return false;
  if (event instanceof KeyboardEvent)
    return type === "keydown" && event.key !== "Escape";
  if (event instanceof PointerEvent)
    return (
      type === (event.pointerType === "mouse" ? "pointerdown" : "pointerup")
    );
  return type === "mousedown" || type === "touchend";
}

export class UserActivation {
  get hasBeenActive(): boolean {
    return activation().hasBeenActive;
  }

  get isActive(): boolean {
    return performance.now() - activation().last <= ACTIVATION_LIFESPAN;
  }
}

export const userActivation = new UserActivation();

export function consumeActivation(): void {
  activation().last = -Infinity;
}

export function resetActivation(): void {
  Reflect.deleteProperty(globalThis, ACTIVATION);
}

function invokeStep(
  step: Step,
  target: EventTarget,
  event: Event,
  slot: EventSlot,
  phase: number,
): void {
  if (slot.isStopped) return;
  slot.target = target[EVENT_OWNER]();
  if (step.related != null || relatedOf(slot) != null)
    slot.related = step.related?.[EVENT_OWNER]() ?? null;
  slot.phase = step.target == null ? phase : AT_TARGET;
  invoke(step.item, event, slot, phase);
  if (phase === BUBBLING_PHASE) invokeHandler(step.item, event, slot);
}

export function dispatch(target: EventTarget, event: Event): void {
  const slot = eventSlot(event);
  if (isActivating(event, slot)) {
    const state = activation();
    state.hasBeenActive = true;
    state.last = performance.now();
  }
  const related = relatedOf(slot);
  slot.dispatchTarget = target;
  const steps = eventPath(target, event, related);
  const targets: Array<EventTarget> = [];
  let final: EventTarget = target;
  for (const step of steps) {
    final = step.target ?? final;
    targets.push(final);
  }
  slot.path = steps.map((step) => step.item);
  slot.target = target[EVENT_OWNER]();
  slot.isDispatching = true;
  for (const [index, step] of [...steps.entries()].toReversed())
    invokeStep(step, targets[index] ?? target, event, slot, CAPTURING_PHASE);
  for (const [index, step] of steps.entries())
    if (step.target != null || slot.bubbles)
      invokeStep(step, targets[index] ?? target, event, slot, BUBBLING_PHASE);
  slot.target = final[EVENT_OWNER]();
  if (related != null)
    slot.related = (steps.at(-1)?.related ?? related)[EVENT_OWNER]();
  slot.phase = NONE;
  slot.owner = null;
  slot.current = null;
  slot.isDispatching = false;
  slot.isStopped = false;
  slot.isImmediateStopped = false;
}

export function family<T extends object>(
  key: keyof T & string,
): {
  init: (event: Event, data: T) => void;
  of: (event: object) => EventSlot & T;
} {
  return {
    init: (event, data) => {
      Object.assign(eventSlot(event), data);
    },
    of: (event) => {
      const slot = eventSlot(event);
      if (!Object.hasOwn(slot, key)) throw illegal();
      return slot as EventSlot & T;
    },
  };
}

type UIEventInit = EventInit & { detail?: number; view?: unknown };

const ui = family<{ detail: number; view: unknown }>("view");

export class UIEvent extends Event {
  constructor(type: string, init: UIEventInit = {}) {
    super(type, init);
    ui.init(this, { detail: init.detail ?? 0, view: init.view ?? null });
  }

  get detail(): number {
    return ui.of(this).detail;
  }

  get view(): unknown {
    return ui.of(this).view;
  }
}

const custom = family<{ customDetail: unknown }>("customDetail");

export class CustomEvent<T = unknown> extends Event {
  constructor(type: string, init: EventInit & { detail?: T } = {}) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'CustomEvent': 1 argument required, but only 0 present.",
      );
    super(type, init);
    custom.init(this, { customDetail: init.detail ?? null });
  }

  get detail(): T | null {
    return custom.of(this).customDetail as T | null;
  }
}

type ModifierInit = {
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
};

type Modifiers = {
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
};

const modifiers = family<Modifiers>("metaKey");

function setModifiers(event: Event, init: ModifierInit): void {
  const slot = eventSlot(event) as EventSlot & Modifiers;
  slot.ctrlKey = init.ctrlKey ?? false;
  slot.shiftKey = init.shiftKey ?? false;
  slot.altKey = init.altKey ?? false;
  slot.metaKey = init.metaKey ?? false;
}

function isModifierActive(event: object, key: string): boolean {
  const slot = modifiers.of(event);
  switch (key) {
    case "Control": {
      return slot.ctrlKey;
    }
    case "Shift": {
      return slot.shiftKey;
    }
    case "Alt": {
      return slot.altKey;
    }
    case "Meta": {
      return slot.metaKey;
    }
    default: {
      return false;
    }
  }
}

export function scroll(axis: "scrollX" | "scrollY"): number {
  const value: unknown = Reflect.get(globalThis, axis);
  return typeof value === "number" ? value : 0;
}

export type MouseEventInit = UIEventInit &
  ModifierInit & {
    button?: number;
    buttons?: number;
    clientX?: number;
    clientY?: number;
    screenX?: number;
    screenY?: number;
    relatedTarget?: EventTarget | null;
  };

type MouseData = {
  button: number;
  buttons: number;
  clientX: number;
  clientY: number;
  screenX: number;
  screenY: number;
  pageX: number;
  pageY: number;
};

const mouse = family<MouseData & Modifiers>("buttons");

export class MouseEvent extends UIEvent {
  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    setModifiers(this, init);
    const slot = eventSlot(this) as EventSlot & MouseData;
    const clientX = init.clientX ?? 0;
    const clientY = init.clientY ?? 0;
    slot.button = init.button ?? 0;
    slot.buttons = init.buttons ?? 0;
    slot.clientX = clientX;
    slot.clientY = clientY;
    slot.screenX = init.screenX ?? 0;
    slot.screenY = init.screenY ?? 0;
    slot.pageX = clientX + scroll("scrollX");
    slot.pageY = clientY + scroll("scrollY");
    slot.related = init.relatedTarget ?? null;
  }

  get screenX(): number {
    return mouse.of(this).screenX;
  }

  get screenY(): number {
    return mouse.of(this).screenY;
  }

  get clientX(): number {
    return mouse.of(this).clientX;
  }

  get clientY(): number {
    return mouse.of(this).clientY;
  }

  get ctrlKey(): boolean {
    return mouse.of(this).ctrlKey;
  }

  get shiftKey(): boolean {
    return mouse.of(this).shiftKey;
  }

  get altKey(): boolean {
    return mouse.of(this).altKey;
  }

  get metaKey(): boolean {
    return mouse.of(this).metaKey;
  }

  get button(): number {
    return mouse.of(this).button;
  }

  get buttons(): number {
    return mouse.of(this).buttons;
  }

  get relatedTarget(): EventTarget | null {
    return mouse.of(this).related as EventTarget | null;
  }

  get pageX(): number {
    return mouse.of(this).pageX;
  }

  get pageY(): number {
    return mouse.of(this).pageY;
  }

  get x(): number {
    return mouse.of(this).clientX;
  }

  get y(): number {
    return mouse.of(this).clientY;
  }

  getModifierState(key: string): boolean {
    return isModifierActive(this, key);
  }
}

export type PointerEventInit = MouseEventInit & {
  pointerId?: number;
  pointerType?: string;
  isPrimary?: boolean;
  width?: number;
  height?: number;
  pressure?: number;
};

type PointerData = {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  width: number;
  height: number;
  pressure: number;
};

const pointer = family<PointerData>("pointerType");

export class PointerEvent extends MouseEvent {
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    const slot = eventSlot(this) as EventSlot & PointerData;
    slot.pointerId = init.pointerId ?? 0;
    slot.width = init.width ?? 1;
    slot.height = init.height ?? 1;
    slot.pressure = init.pressure ?? 0;
    slot.pointerType = init.pointerType ?? "";
    slot.isPrimary = init.isPrimary ?? false;
  }

  get pointerId(): number {
    return pointer.of(this).pointerId;
  }

  get width(): number {
    return pointer.of(this).width;
  }

  get height(): number {
    return pointer.of(this).height;
  }

  get pressure(): number {
    return pointer.of(this).pressure;
  }

  get pointerType(): string {
    return pointer.of(this).pointerType;
  }

  get isPrimary(): boolean {
    return pointer.of(this).isPrimary;
  }
}

export type TouchInit = {
  identifier: number;
  target: EventTarget | object;
  clientX?: number;
  clientY?: number;
  screenX?: number;
  screenY?: number;
  pageX?: number;
  pageY?: number;
  radiusX?: number;
  radiusY?: number;
  rotationAngle?: number;
  force?: number;
};

const touches = slotted<Required<TouchInit>>();

export class Touch {
  constructor(init: TouchInit) {
    touches.slots.set(this, {
      identifier: init.identifier,
      target: init.target,
      clientX: init.clientX ?? 0,
      clientY: init.clientY ?? 0,
      screenX: init.screenX ?? 0,
      screenY: init.screenY ?? 0,
      pageX: init.pageX ?? 0,
      pageY: init.pageY ?? 0,
      radiusX: init.radiusX ?? 0,
      radiusY: init.radiusY ?? 0,
      rotationAngle: init.rotationAngle ?? 0,
      force: init.force ?? 0,
    });
  }

  get identifier(): number {
    return touches.slot(this).identifier;
  }

  get target(): EventTarget | object {
    return touches.slot(this).target;
  }

  get screenX(): number {
    return touches.slot(this).screenX;
  }

  get screenY(): number {
    return touches.slot(this).screenY;
  }

  get clientX(): number {
    return touches.slot(this).clientX;
  }

  get clientY(): number {
    return touches.slot(this).clientY;
  }

  get pageX(): number {
    return touches.slot(this).pageX;
  }

  get pageY(): number {
    return touches.slot(this).pageY;
  }

  get radiusX(): number {
    return touches.slot(this).radiusX;
  }

  get radiusY(): number {
    return touches.slot(this).radiusY;
  }

  get rotationAngle(): number {
    return touches.slot(this).rotationAngle;
  }

  get force(): number {
    return touches.slot(this).force;
  }
}

const touchLists = slotted<Array<Touch>>();

export class TouchList {
  readonly [index: number]: Touch;

  constructor(list: Array<Touch> = []) {
    touchLists.slots.set(this, list);
    for (const [index, touch] of list.entries())
      Object.defineProperty(this, index, {
        value: touch,
        enumerable: true,
        configurable: true,
      });
  }

  get length(): number {
    return touchLists.slot(this).length;
  }

  item(index: number): Touch | null {
    return touchLists.slot(this)[index] ?? null;
  }

  *[Symbol.iterator](): Generator<Touch> {
    yield* touchLists.slot(this);
  }
}

export type TouchEventInit = UIEventInit &
  ModifierInit & {
    touches?: Array<Touch>;
    targetTouches?: Array<Touch>;
    changedTouches?: Array<Touch>;
  };

type TouchData = {
  touches: TouchList;
  targetTouches: TouchList;
  changedTouches: TouchList;
};

const touch = family<TouchData & Modifiers>("changedTouches");

export class TouchEvent extends UIEvent {
  constructor(type: string, init: TouchEventInit = {}) {
    super(type, init);
    setModifiers(this, init);
    const slot = eventSlot(this) as EventSlot & TouchData;
    slot.touches = new TouchList(init.touches);
    slot.targetTouches = new TouchList(init.targetTouches);
    slot.changedTouches = new TouchList(init.changedTouches);
  }

  get touches(): TouchList {
    return touch.of(this).touches;
  }

  get targetTouches(): TouchList {
    return touch.of(this).targetTouches;
  }

  get changedTouches(): TouchList {
    return touch.of(this).changedTouches;
  }

  get altKey(): boolean {
    return touch.of(this).altKey;
  }

  get metaKey(): boolean {
    return touch.of(this).metaKey;
  }

  get ctrlKey(): boolean {
    return touch.of(this).ctrlKey;
  }

  get shiftKey(): boolean {
    return touch.of(this).shiftKey;
  }

  getModifierState(key: string): boolean {
    return isModifierActive(this, key);
  }
}

export type KeyboardEventInit = UIEventInit &
  ModifierInit & {
    key?: string;
    code?: string;
    repeat?: boolean;
    isComposing?: boolean;
    location?: number;
    keyCode?: number;
    charCode?: number;
    which?: number;
  };

type KeyboardData = {
  key: string;
  code: string;
  location: number;
  repeat: boolean;
  keyComposing: boolean;
  charCode: number;
  keyCode: number;
  which: number;
};

const keyboard = family<KeyboardData & Modifiers>("keyComposing");

export class KeyboardEvent extends UIEvent {
  constructor(type: string, init: KeyboardEventInit = {}) {
    super(type, init);
    setModifiers(this, init);
    const slot = eventSlot(this) as EventSlot & KeyboardData;
    slot.key = init.key ?? "";
    slot.code = init.code ?? "";
    slot.location = init.location ?? 0;
    slot.repeat = init.repeat ?? false;
    slot.keyComposing = init.isComposing ?? false;
    slot.charCode = init.charCode ?? 0;
    slot.keyCode = init.keyCode ?? 0;
    slot.which = init.which ?? slot.keyCode;
  }

  get key(): string {
    return keyboard.of(this).key;
  }

  get code(): string {
    return keyboard.of(this).code;
  }

  get location(): number {
    return keyboard.of(this).location;
  }

  get ctrlKey(): boolean {
    return keyboard.of(this).ctrlKey;
  }

  get shiftKey(): boolean {
    return keyboard.of(this).shiftKey;
  }

  get altKey(): boolean {
    return keyboard.of(this).altKey;
  }

  get metaKey(): boolean {
    return keyboard.of(this).metaKey;
  }

  get repeat(): boolean {
    return keyboard.of(this).repeat;
  }

  get isComposing(): boolean {
    return keyboard.of(this).keyComposing;
  }

  get charCode(): number {
    return keyboard.of(this).charCode;
  }

  get keyCode(): number {
    return keyboard.of(this).keyCode;
  }

  get which(): number {
    return keyboard.of(this).which;
  }

  getModifierState(key: string): boolean {
    return isModifierActive(this, key);
  }
}

const focus = family<{ isFocus: true }>("isFocus");

export class FocusEvent extends UIEvent {
  constructor(
    type: string,
    init: UIEventInit & { relatedTarget?: EventTarget | null } = {},
  ) {
    super(type, init);
    focus.init(this, { isFocus: true });
    eventSlot(this).related = init.relatedTarget ?? null;
  }

  get relatedTarget(): EventTarget | null {
    return focus.of(this).related as EventTarget | null;
  }
}

export type InputEventInit = UIEventInit & {
  data?: string | null;
  dataTransfer?: object | null;
  inputType?: string;
  isComposing?: boolean;
};

const input = family<{
  inputData: string | null;
  inputType: string;
  inputComposing: boolean;
  dataTransfer: object | null;
}>("inputType");

export class InputEvent extends UIEvent {
  constructor(type: string, init: InputEventInit = {}) {
    super(type, init);
    input.init(this, {
      inputData: init.data ?? null,
      inputType: init.inputType ?? "",
      inputComposing: init.isComposing ?? false,
      dataTransfer: init.dataTransfer ?? null,
    });
  }

  get data(): string | null {
    return input.of(this).inputData;
  }

  get isComposing(): boolean {
    return input.of(this).inputComposing;
  }

  get inputType(): string {
    return input.of(this).inputType;
  }

  get dataTransfer(): object | null {
    return input.of(this).dataTransfer;
  }
}

const snap = family<{
  snapTargetBlock: EventTarget | null;
  snapTargetInline: EventTarget | null;
}>("snapTargetBlock");

export class SnapEvent extends Event {
  constructor(
    type: string,
    init: EventInit & {
      snapTargetBlock?: EventTarget | null;
      snapTargetInline?: EventTarget | null;
    } = {},
  ) {
    super(type, init);
    snap.init(this, {
      snapTargetBlock: init.snapTargetBlock ?? null,
      snapTargetInline: init.snapTargetInline ?? null,
    });
  }

  get snapTargetBlock(): EventTarget | null {
    return snap.of(this).snapTargetBlock;
  }

  get snapTargetInline(): EventTarget | null {
    return snap.of(this).snapTargetInline;
  }
}

const submit = family<{ submitter: EventTarget | null }>("submitter");

export class SubmitEvent extends Event {
  constructor(
    type: string,
    init: EventInit & { submitter?: EventTarget | null } = {},
  ) {
    super(type, init);
    submit.init(this, { submitter: init.submitter ?? null });
  }

  get submitter(): EventTarget | null {
    return submit.of(this).submitter;
  }
}

const formData = family<{ formData: object }>("formData");

export class FormDataEvent extends Event {
  constructor(type: string, init: EventInit & { formData: object }) {
    super(type, init);
    formData.init(this, { formData: init.formData });
  }

  get formData(): object {
    return formData.of(this).formData;
  }
}

const toggle = family<{
  oldState: string;
  newState: string;
  source: EventTarget | null;
}>("oldState");

export class ToggleEvent extends Event {
  constructor(
    type: string,
    init: EventInit & {
      oldState?: string;
      newState?: string;
      source?: EventTarget | null;
    } = {},
  ) {
    super(type, init);
    toggle.init(this, {
      oldState: init.oldState ?? "",
      newState: init.newState ?? "",
      source: init.source ?? null,
    });
  }

  get oldState(): string {
    return toggle.of(this).oldState;
  }

  get newState(): string {
    return toggle.of(this).newState;
  }

  get source(): EventTarget | null {
    return toggle.of(this).source;
  }
}

const popState = family<{ state: unknown }>("state");

export class PopStateEvent extends Event {
  constructor(type: string, init: EventInit & { state?: unknown } = {}) {
    super(type, init);
    popState.init(this, { state: init.state ?? null });
  }

  get state(): unknown {
    return popState.of(this).state;
  }

  get hasUAVisualTransition(): boolean {
    popState.of(this);
    return false;
  }
}

const hashChange = family<{ oldURL: string; newURL: string }>("oldURL");

export class HashChangeEvent extends Event {
  constructor(
    type: string,
    init: EventInit & { oldURL?: string; newURL?: string } = {},
  ) {
    super(type, init);
    hashChange.init(this, {
      oldURL: init.oldURL ?? "",
      newURL: init.newURL ?? "",
    });
  }

  get oldURL(): string {
    return hashChange.of(this).oldURL;
  }

  get newURL(): string {
    return hashChange.of(this).newURL;
  }
}

const mediaQuery = family<{ mediaText: string; isMatching: boolean }>(
  "mediaText",
);

export class MediaQueryListEvent extends Event {
  constructor(
    type: string,
    init: EventInit & { media?: string; matches?: boolean } = {},
  ) {
    super(type, init);
    mediaQuery.init(this, {
      mediaText: init.media ?? "",
      isMatching: init.matches ?? false,
    });
  }

  get media(): string {
    return mediaQuery.of(this).mediaText;
  }

  get matches(): boolean {
    return mediaQuery.of(this).isMatching;
  }
}

const pageTransition = family<{ persisted: boolean }>("persisted");

export class PageTransitionEvent extends Event {
  constructor(type: string, init: EventInit & { persisted?: boolean } = {}) {
    super(type, init);
    pageTransition.init(this, { persisted: init.persisted ?? false });
  }

  get persisted(): boolean {
    return pageTransition.of(this).persisted;
  }
}

const errorEvent = family<{
  message: string;
  filename: string;
  lineno: number;
  colno: number;
  error: unknown;
}>("lineno");

export class ErrorEvent extends Event {
  constructor(
    type: string,
    init: EventInit & {
      message?: string;
      filename?: string;
      lineno?: number;
      colno?: number;
      error?: unknown;
    } = {},
  ) {
    super(type, init);
    errorEvent.init(this, {
      message: init.message ?? "",
      filename: init.filename ?? "",
      lineno: init.lineno ?? 0,
      colno: init.colno ?? 0,
      error: init.error,
    });
  }

  get message(): string {
    return errorEvent.of(this).message;
  }

  get filename(): string {
    return errorEvent.of(this).filename;
  }

  get lineno(): number {
    return errorEvent.of(this).lineno;
  }

  get colno(): number {
    return errorEvent.of(this).colno;
  }

  get error(): unknown {
    return errorEvent.of(this).error;
  }
}

export function uncaughtEvent(error: unknown, fallback: string): ErrorEvent {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  const match = /((?:https?|file):\/\/[^\s()]+?):(\d+):(\d+)/.exec(stack);
  return new ErrorEvent("error", {
    cancelable: true,
    message: `Uncaught ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
    filename: match?.[1] ?? fallback,
    lineno: Number(match?.[2] ?? 0),
    colno: Number(match?.[3] ?? 0),
    error,
  });
}

const message = family<{
  data: unknown;
  origin: string;
  lastEventId: string;
  source: unknown;
  ports: ReadonlyArray<unknown>;
}>("lastEventId");

export class MessageEvent<T = unknown> extends Event {
  constructor(
    type: string,
    init: EventInit & {
      data?: T;
      origin?: string;
      lastEventId?: string;
      source?: unknown;
      ports?: Iterable<unknown>;
    } = {},
  ) {
    super(type, init);
    message.init(this, {
      data: init.data,
      origin: init.origin ?? "",
      lastEventId: init.lastEventId ?? "",
      source: init.source ?? null,
      ports: Object.freeze([...(init.ports ?? [])]),
    });
  }

  get data(): T {
    return message.of(this).data as T;
  }

  get origin(): string {
    return message.of(this).origin;
  }

  get lastEventId(): string {
    return message.of(this).lastEventId;
  }

  get source(): unknown {
    return message.of(this).source;
  }

  get ports(): ReadonlyArray<unknown> {
    return message.of(this).ports;
  }
}

const close = family<{ code: number; reason: string; wasClean: boolean }>(
  "wasClean",
);

export class CloseEvent extends Event {
  constructor(
    type: string,
    init: EventInit & {
      code?: number;
      reason?: string;
      wasClean?: boolean;
    } = {},
  ) {
    super(type, init);
    close.init(this, {
      code: init.code ?? 0,
      reason: init.reason ?? "",
      wasClean: init.wasClean ?? false,
    });
  }

  get wasClean(): boolean {
    return close.of(this).wasClean;
  }

  get code(): number {
    return close.of(this).code;
  }

  get reason(): string {
    return close.of(this).reason;
  }
}

const progress = family<{
  lengthComputable: boolean;
  loaded: number;
  total: number;
}>("lengthComputable");

export class ProgressEvent extends Event {
  constructor(
    type: string,
    init: EventInit & {
      lengthComputable?: boolean;
      loaded?: number;
      total?: number;
    } = {},
  ) {
    super(type, init);
    progress.init(this, {
      lengthComputable: init.lengthComputable ?? false,
      loaded: init.loaded ?? 0,
      total: init.total ?? 0,
    });
  }

  get lengthComputable(): boolean {
    return progress.of(this).lengthComputable;
  }

  get loaded(): number {
    return progress.of(this).loaded;
  }

  get total(): number {
    return progress.of(this).total;
  }
}

for (const type of [
  UIEvent,
  CustomEvent,
  MouseEvent,
  PointerEvent,
  Touch,
  TouchList,
  TouchEvent,
  KeyboardEvent,
  FocusEvent,
  InputEvent,
  SnapEvent,
  SubmitEvent,
  FormDataEvent,
  ToggleEvent,
  PopStateEvent,
  HashChangeEvent,
  MediaQueryListEvent,
  PageTransitionEvent,
  ErrorEvent,
  MessageEvent,
  CloseEvent,
  ProgressEvent,
])
  idl(type);

const signals = slotted<{ aborted: boolean; reason: unknown }>();
const SIGNAL = Symbol("AbortSignal");

export class AbortSignal extends EventTarget {
  static abort(reason?: unknown): AbortSignal {
    const controller = new AbortController();
    controller.abort(reason);
    return controller.signal;
  }

  static timeout(milliseconds: number): AbortSignal {
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort(new DOMException("signal timed out", "TimeoutError"));
    }, milliseconds);
    return controller.signal;
  }

  static any(signals: Iterable<AbortSignal>): AbortSignal {
    const controller = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) {
        controller.abort(signal.reason);
        break;
      }
      signal.addEventListener(
        "abort",
        () => {
          controller.abort(signal.reason);
        },
        { once: true, signal: controller.signal },
      );
    }
    return controller.signal;
  }

  declare onabort: ((event: Event) => void) | null;

  constructor(token?: symbol) {
    super();
    if (token !== SIGNAL) throw new TypeError("Illegal constructor");
    signals.slots.set(this, { aborted: false, reason: undefined });
  }

  get aborted(): boolean {
    return signals.slot(this).aborted;
  }

  get reason(): unknown {
    return signals.slot(this).reason;
  }

  throwIfAborted(): void {
    const { aborted, reason } = signals.slot(this);
    if (aborted) throw reason;
  }
}

withEventHandlers(AbortSignal, ["abort"]);
const controllers = slotted<AbortSignal>();

export class AbortController {
  constructor() {
    controllers.slots.set(this, new AbortSignal(SIGNAL));
  }

  get signal(): AbortSignal {
    return controllers.slot(this);
  }

  abort(reason?: unknown): void {
    const signal = controllers.slot(this);
    const slot = signals.slot(signal);
    if (slot.aborted) return;
    slot.aborted = true;
    slot.reason =
      reason ??
      new DOMException("signal is aborted without reason", "AbortError");
    signal.dispatchEvent(new Event("abort"));
  }
}

idl(AbortSignal);
idl(AbortController);
