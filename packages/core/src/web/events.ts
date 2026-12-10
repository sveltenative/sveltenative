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

export class DOMException extends Error {
  override readonly name: string;
  readonly code: number;

  constructor(message = "", name = "Error") {
    super(message);
    this.name = name;
    this.code = CODES[name] ?? 0;
  }
}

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

export class Event {
  static readonly NONE = NONE;
  static readonly CAPTURING_PHASE = CAPTURING_PHASE;
  static readonly AT_TARGET = AT_TARGET;
  static readonly BUBBLING_PHASE = BUBBLING_PHASE;
  readonly NONE = NONE;
  readonly CAPTURING_PHASE = CAPTURING_PHASE;
  readonly AT_TARGET = AT_TARGET;
  readonly BUBBLING_PHASE = BUBBLING_PHASE;
  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly composed: boolean;
  readonly timeStamp = performance.now();
  isTrusted = false;
  target: object | null = null;
  listenerOwner: object | null = null;
  eventPhase = NONE;
  defaultPrevented = false;
  isStopped = false;
  isImmediateStopped = false;
  isDispatching = false;
  isInPassiveListener = false;
  dispatchTarget: EventTarget | null = null;
  path: Array<EventTarget> = [];
  current: EventTarget | null = null;

  constructor(type: string, init: EventInit = {}) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'Event': 1 argument required, but only 0 present.",
      );
    this.type = type;
    this.bubbles = init.bubbles ?? false;
    this.cancelable = init.cancelable ?? false;
    this.composed = init.composed ?? false;
  }

  get currentTarget(): object | null {
    return this.listenerOwner;
  }

  get srcElement(): object | null {
    return this.target;
  }

  get cancelBubble(): boolean {
    return this.isStopped;
  }

  set cancelBubble(value: boolean) {
    if (value) this.isStopped = true;
  }

  get returnValue(): boolean {
    return !this.defaultPrevented;
  }

  set returnValue(value: boolean) {
    if (!value) this.preventDefault();
  }

  preventDefault(): void {
    if (this.cancelable && !this.isInPassiveListener)
      this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.isStopped = true;
  }

  stopImmediatePropagation(): void {
    this.isStopped = true;
    this.isImmediateStopped = true;
  }

  composedPath(): Array<object> {
    const { current } = this;
    if (current == null || !this.isDispatching) return [];
    return this.path
      .filter((item) => shadows.current?.isHidden(item, current) !== true)
      .map((item) => item[EVENT_OWNER]());
  }
}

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

function invoke(target: EventTarget, event: Event, phase: number): void {
  const list = registry.get(target)?.get(event.type);
  if (list == null || list.length === 0) return;
  const owner = target[EVENT_OWNER]();
  event.current = target;
  event.listenerOwner = owner;
  for (const listener of list) {
    if (!isInPhase(listener, phase)) continue;
    if (listener.once)
      target.removeEventListener(event.type, listener.callback, listener);
    event.isInPassiveListener = listener.passive;
    call(listener.callback, owner, event);
    event.isInPassiveListener = false;
    if (event.isImmediateStopped) return;
  }
}

const HANDLERS = Symbol("event handlers");

export function withEventHandlers(type: { prototype: object }): void {
  Object.defineProperty(type.prototype, HANDLERS, { value: true });
}

function invokeHandler(target: EventTarget, event: Event): void {
  if (Reflect.get(target, HANDLERS) !== true) return;
  const owner = target[EVENT_OWNER]();
  const handler: unknown = Reflect.get(owner, `on${event.type}`);
  if (typeof handler !== "function" || event.isImmediateStopped) return;
  event.listenerOwner = owner;
  event.current = target;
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
    if (event.isDispatching)
      throw new DOMException(
        "Failed to execute 'dispatchEvent' on 'EventTarget': The event is already being dispatched.",
        "InvalidStateError",
      );
    event.isTrusted = false;
    dispatch(this, event);
    return !event.defaultPrevented;
  }
}

type Step = {
  item: EventTarget;
  target: EventTarget | null;
  related: EventTarget | null;
};

function relatedOf(event: Event): EventTarget | null {
  const related: unknown = Reflect.get(event, "relatedTarget");
  return related instanceof EventTarget ? related : null;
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

function isActivating(event: Event): boolean {
  if (!event.isTrusted) return false;
  if (event instanceof KeyboardEvent)
    return event.type === "keydown" && event.key !== "Escape";
  if (event instanceof PointerEvent)
    return event.pointerType === "mouse"
      ? event.type === "pointerdown"
      : event.type === "pointerup";
  return event.type === "mousedown" || event.type === "touchend";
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
  phase: number,
): void {
  if (event.isStopped) return;
  event.target = target[EVENT_OWNER]();
  if (step.related != null || relatedOf(event) != null)
    Reflect.set(event, "relatedTarget", step.related?.[EVENT_OWNER]() ?? null);
  event.eventPhase = step.target == null ? phase : AT_TARGET;
  invoke(step.item, event, phase);
  if (phase === BUBBLING_PHASE) invokeHandler(step.item, event);
}

export function dispatch(target: EventTarget, event: Event): void {
  if (isActivating(event)) {
    const state = activation();
    state.hasBeenActive = true;
    state.last = performance.now();
  }
  const related = relatedOf(event);
  event.dispatchTarget = target;
  const steps = eventPath(target, event, related);
  const targets: Array<EventTarget> = [];
  let final: EventTarget = target;
  for (const step of steps) {
    final = step.target ?? final;
    targets.push(final);
  }
  event.path = steps.map((step) => step.item);
  event.target = target[EVENT_OWNER]();
  event.isDispatching = true;
  for (const [index, step] of [...steps.entries()].toReversed())
    invokeStep(step, targets[index] ?? target, event, CAPTURING_PHASE);
  for (const [index, step] of steps.entries())
    if (step.target != null || event.bubbles)
      invokeStep(step, targets[index] ?? target, event, BUBBLING_PHASE);
  event.target = final[EVENT_OWNER]();
  if (related != null)
    Reflect.set(
      event,
      "relatedTarget",
      (steps.at(-1)?.related ?? related)[EVENT_OWNER](),
    );
  event.eventPhase = NONE;
  event.listenerOwner = null;
  event.current = null;
  event.isDispatching = false;
  event.isStopped = false;
  event.isImmediateStopped = false;
}

type UIEventInit = EventInit & { detail?: number; view?: unknown };

export class UIEvent extends Event {
  readonly detail: number;
  readonly view: unknown;

  constructor(type: string, init: UIEventInit = {}) {
    super(type, init);
    this.detail = init.detail ?? 0;
    this.view = init.view ?? null;
  }
}

export class CustomEvent<T = unknown> extends Event {
  readonly detail: T | null;

  constructor(type: string, init: EventInit & { detail?: T } = {}) {
    if (arguments.length === 0)
      throw new TypeError(
        "Failed to construct 'CustomEvent': 1 argument required, but only 0 present.",
      );
    super(type, init);
    this.detail = init.detail ?? null;
  }
}

type ModifierInit = {
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
};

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

export class MouseEvent extends UIEvent {
  readonly button: number;
  readonly buttons: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly relatedTarget: EventTarget | null;

  readonly pageX: number;
  readonly pageY: number;

  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    this.pageX = (init.clientX ?? 0) + scroll("scrollX");
    this.pageY = (init.clientY ?? 0) + scroll("scrollY");
    this.button = init.button ?? 0;
    this.buttons = init.buttons ?? 0;
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.screenX = init.screenX ?? 0;
    this.screenY = init.screenY ?? 0;
    this.ctrlKey = init.ctrlKey ?? false;
    this.shiftKey = init.shiftKey ?? false;
    this.altKey = init.altKey ?? false;
    this.metaKey = init.metaKey ?? false;
    this.relatedTarget = init.relatedTarget ?? null;
  }

  get x(): number {
    return this.clientX;
  }

  get y(): number {
    return this.clientY;
  }

  getModifierState(key: string): boolean {
    switch (key) {
      case "Control": {
        return this.ctrlKey;
      }
      case "Shift": {
        return this.shiftKey;
      }
      case "Alt": {
        return this.altKey;
      }
      case "Meta": {
        return this.metaKey;
      }
      default: {
        return false;
      }
    }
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

export class PointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  readonly width: number;
  readonly height: number;
  readonly pressure: number;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? "";
    this.isPrimary = init.isPrimary ?? false;
    this.width = init.width ?? 1;
    this.height = init.height ?? 1;
    this.pressure = init.pressure ?? 0;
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

export class Touch {
  readonly identifier: number;
  readonly target: EventTarget | object;
  readonly clientX: number;
  readonly clientY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly pageX: number;
  readonly pageY: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly rotationAngle: number;
  readonly force: number;

  constructor(init: TouchInit) {
    this.identifier = init.identifier;
    this.target = init.target;
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.screenX = init.screenX ?? 0;
    this.screenY = init.screenY ?? 0;
    this.pageX = init.pageX ?? 0;
    this.pageY = init.pageY ?? 0;
    this.radiusX = init.radiusX ?? 0;
    this.radiusY = init.radiusY ?? 0;
    this.rotationAngle = init.rotationAngle ?? 0;
    this.force = init.force ?? 0;
  }
}

export class TouchList {
  readonly [index: number]: Touch;
  readonly length: number;

  constructor(touches: Array<Touch> = []) {
    this.length = touches.length;
    for (const [index, touch] of touches.entries())
      Object.defineProperty(this, index, { value: touch, enumerable: true });
  }

  item(index: number): Touch | null {
    return this[index] ?? null;
  }

  *[Symbol.iterator](): Generator<Touch> {
    for (let index = 0; index < this.length; index++) yield this[index]!;
  }
}

export type TouchEventInit = UIEventInit &
  ModifierInit & {
    touches?: Array<Touch>;
    targetTouches?: Array<Touch>;
    changedTouches?: Array<Touch>;
  };

export class TouchEvent extends UIEvent {
  readonly touches: TouchList;
  readonly targetTouches: TouchList;
  readonly changedTouches: TouchList;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;

  constructor(type: string, init: TouchEventInit = {}) {
    super(type, init);
    this.touches = new TouchList(init.touches);
    this.targetTouches = new TouchList(init.targetTouches);
    this.changedTouches = new TouchList(init.changedTouches);
    this.ctrlKey = init.ctrlKey ?? false;
    this.shiftKey = init.shiftKey ?? false;
    this.altKey = init.altKey ?? false;
    this.metaKey = init.metaKey ?? false;
  }

  getModifierState(key: string): boolean {
    return MouseEvent.prototype.getModifierState.call(this, key);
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

export class KeyboardEvent extends UIEvent {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly location: number;
  readonly keyCode: number;
  readonly charCode: number;
  readonly which: number;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;

  constructor(type: string, init: KeyboardEventInit = {}) {
    super(type, init);
    this.key = init.key ?? "";
    this.code = init.code ?? "";
    this.repeat = init.repeat ?? false;
    this.isComposing = init.isComposing ?? false;
    this.location = init.location ?? 0;
    this.keyCode = init.keyCode ?? 0;
    this.charCode = init.charCode ?? 0;
    this.which = init.which ?? this.keyCode;
    this.ctrlKey = init.ctrlKey ?? false;
    this.shiftKey = init.shiftKey ?? false;
    this.altKey = init.altKey ?? false;
    this.metaKey = init.metaKey ?? false;
  }

  getModifierState(key: string): boolean {
    return MouseEvent.prototype.getModifierState.call(this, key);
  }
}

export class FocusEvent extends UIEvent {
  readonly relatedTarget: EventTarget | null;

  constructor(
    type: string,
    init: UIEventInit & { relatedTarget?: EventTarget | null } = {},
  ) {
    super(type, init);
    this.relatedTarget = init.relatedTarget ?? null;
  }
}

export type InputEventInit = UIEventInit & {
  data?: string | null;
  dataTransfer?: object | null;
  inputType?: string;
  isComposing?: boolean;
};

export class InputEvent extends UIEvent {
  readonly data: string | null;
  readonly inputType: string;
  readonly isComposing: boolean;
  readonly dataTransfer: object | null;

  constructor(type: string, init: InputEventInit = {}) {
    super(type, init);
    this.data = init.data ?? null;
    this.dataTransfer = init.dataTransfer ?? null;
    this.inputType = init.inputType ?? "";
    this.isComposing = init.isComposing ?? false;
  }
}

export class SnapEvent extends Event {
  readonly snapTargetBlock: EventTarget | null;
  readonly snapTargetInline: EventTarget | null;

  constructor(
    type: string,
    init: EventInit & {
      snapTargetBlock?: EventTarget | null;
      snapTargetInline?: EventTarget | null;
    } = {},
  ) {
    super(type, init);
    this.snapTargetBlock = init.snapTargetBlock ?? null;
    this.snapTargetInline = init.snapTargetInline ?? null;
  }
}

export class SubmitEvent extends Event {
  readonly submitter: EventTarget | null;

  constructor(
    type: string,
    init: EventInit & { submitter?: EventTarget | null } = {},
  ) {
    super(type, init);
    this.submitter = init.submitter ?? null;
  }
}

export class FormDataEvent extends Event {
  readonly formData: object;

  constructor(type: string, init: EventInit & { formData: object }) {
    super(type, init);
    this.formData = init.formData;
  }
}

export class ToggleEvent extends Event {
  readonly oldState: string;
  readonly newState: string;
  readonly source: EventTarget | null;

  constructor(
    type: string,
    init: EventInit & {
      oldState?: string;
      newState?: string;
      source?: EventTarget | null;
    } = {},
  ) {
    super(type, init);
    this.oldState = init.oldState ?? "";
    this.newState = init.newState ?? "";
    this.source = init.source ?? null;
  }
}

export class PopStateEvent extends Event {
  readonly state: unknown;
  readonly hasUAVisualTransition = false;

  constructor(type: string, init: EventInit & { state?: unknown } = {}) {
    super(type, init);
    this.state = init.state ?? null;
  }
}

export class HashChangeEvent extends Event {
  readonly oldURL: string;
  readonly newURL: string;

  constructor(
    type: string,
    init: EventInit & { oldURL?: string; newURL?: string } = {},
  ) {
    super(type, init);
    this.oldURL = init.oldURL ?? "";
    this.newURL = init.newURL ?? "";
  }
}

export class PageTransitionEvent extends Event {
  readonly persisted: boolean;

  constructor(type: string, init: EventInit & { persisted?: boolean } = {}) {
    super(type, init);
    this.persisted = init.persisted ?? false;
  }
}

export class ErrorEvent extends Event {
  readonly message: string;
  readonly filename: string;
  readonly lineno: number;
  readonly colno: number;
  readonly error: unknown;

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
    this.message = init.message ?? "";
    this.filename = init.filename ?? "";
    this.lineno = init.lineno ?? 0;
    this.colno = init.colno ?? 0;
    this.error = init.error;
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

export class MessageEvent<T = unknown> extends Event {
  readonly data: T;
  readonly origin: string;
  readonly lastEventId: string;
  readonly source: unknown;
  readonly ports: ReadonlyArray<unknown>;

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
    this.data = init.data as T;
    this.origin = init.origin ?? "";
    this.lastEventId = init.lastEventId ?? "";
    this.source = init.source ?? null;
    this.ports = Object.freeze([...(init.ports ?? [])]);
  }
}

export class CloseEvent extends Event {
  readonly code: number;
  readonly reason: string;
  readonly wasClean: boolean;

  constructor(
    type: string,
    init: EventInit & {
      code?: number;
      reason?: string;
      wasClean?: boolean;
    } = {},
  ) {
    super(type, init);
    this.code = init.code ?? 0;
    this.reason = init.reason ?? "";
    this.wasClean = init.wasClean ?? false;
  }
}

export class ProgressEvent extends Event {
  readonly lengthComputable: boolean;
  readonly loaded: number;
  readonly total: number;

  constructor(
    type: string,
    init: EventInit & {
      lengthComputable?: boolean;
      loaded?: number;
      total?: number;
    } = {},
  ) {
    super(type, init);
    this.lengthComputable = init.lengthComputable ?? false;
    this.loaded = init.loaded ?? 0;
    this.total = init.total ?? 0;
  }
}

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

  aborted = false;
  reason: unknown = undefined;
  onabort: ((event: Event) => void) | null = null;

  throwIfAborted(): void {
    if (this.aborted) throw this.reason;
  }
}

withEventHandlers(AbortSignal);

export class AbortController {
  readonly signal = new AbortSignal();

  abort(reason?: unknown): void {
    const { signal } = this;
    if (signal.aborted) return;
    signal.aborted = true;
    signal.reason =
      reason ??
      new DOMException("signal is aborted without reason", "AbortError");
    signal.dispatchEvent(new Event("abort"));
  }
}
