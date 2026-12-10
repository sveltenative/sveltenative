import type { SNElement } from "#renderer";
import {
  document,
  elementById,
  flush,
  nativeHost,
  setAnimator,
} from "#renderer";
import {
  dispatch,
  DOMException,
  Event,
  EventTarget,
  withEventHandlers,
} from "#web/events";

type Wire = number | string | null;
type WireTiming = {
  delay: Wire;
  endDelay: Wire;
  fill: FillMode;
  iterationStart: Wire;
  iterations: Wire;
  duration: Wire;
  direction: PlaybackDirection;
  easing: string;
};
type State = {
  id: number;
  kind: "script" | "css-animation" | "css-transition";
  name: string;
  target: number | null;
  playState: AnimationPlayState;
  pending: boolean;
  currentTime: Wire;
  startTime: Wire;
  playbackRate: Wire;
  replaceState: AnimationReplaceState;
  timing: WireTiming;
  composite: CompositeOperation;
  computed: {
    activeDuration: Wire;
    endTime: Wire;
    localTime: Wire;
    progress: Wire;
    currentIteration: Wire;
  };
};
type WireEvent = {
  id: number;
  type: string;
  target: number | null;
  name: string;
  elapsedTime: number;
  currentTime: Wire;
  timelineTime: number;
};
type WireFrame = {
  offset: number | null;
  easing: string;
  composite: string;
  values: Record<string, string>;
};
type FillMode = "none" | "forwards" | "backwards" | "both" | "auto";
type PlaybackDirection =
  | "normal"
  | "reverse"
  | "alternate"
  | "alternate-reverse";
type AnimationPlayState = "idle" | "running" | "paused" | "finished";
type AnimationReplaceState = "active" | "removed" | "persisted";
type Timing = {
  delay: number;
  endDelay: number;
  fill: FillMode;
  iterationStart: number;
  iterations: number;
  duration: number | "auto";
  direction: PlaybackDirection;
  easing: string;
};
type ComputedTiming = Timing & {
  activeDuration: number;
  endTime: number;
  localTime: number | null;
  progress: number | null;
  currentIteration: number | null;
};
type Keyframe = Record<string, unknown>;
type Handler = ((event: Event) => void) | null;

const TIMING_KEYS = [
  "delay",
  "endDelay",
  "fill",
  "iterationStart",
  "iterations",
  "duration",
  "direction",
  "easing",
] as const;

function decode(value: Wire): number | null {
  if (value == null) return null;
  if (typeof value === "number") return value;
  if (value === "Infinity") return Infinity;
  if (value === "-Infinity") return -Infinity;
  return Number(value);
}

function encode(value: unknown): unknown {
  if (typeof value !== "number") return value;
  if (value === Infinity) return "Infinity";
  if (value === -Infinity) return "-Infinity";
  return value;
}

function isFailure(value: unknown): value is { error: string } {
  return (
    typeof value === "object" &&
    value != null &&
    "error" in value &&
    typeof value.error === "string"
  );
}

function fail(name: string): never {
  if (name === "TypeError") throw new TypeError("Invalid animation argument.");
  throw new DOMException(`The animation cannot do that now.`, name);
}

const pump = { isQueued: false };

function call(body: Record<string, unknown>): unknown {
  const host = nativeHost();
  if (host?.animations == null)
    throw new DOMException(
      "This host cannot run animations.",
      "NotSupportedError",
    );
  flush();
  const result = JSON.parse(host.animations(JSON.stringify(body))) as unknown;
  if (!pump.isQueued && body.op !== "events") {
    pump.isQueued = true;
    queueMicrotask(pumpEvents);
  }
  if (isFailure(result)) fail(result.error);
  return result;
}

function stateOf(id: number): State | null {
  return call({ op: "state", id }) as State | null;
}

function kebab(name: string): string {
  if (name === "cssFloat") return "float";
  if (name === "cssOffset") return "offset";
  if (name.startsWith("--")) return name;
  return name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function camel(name: string): string {
  if (name === "float") return "cssFloat";
  if (name === "offset") return "cssOffset";
  if (name.startsWith("--")) return name;
  return name.replaceAll(/-([a-z])/g, (_, letter: string) =>
    letter.toUpperCase(),
  );
}

const RESERVED = new Set(["offset", "easing", "composite"]);

function frameOf(keyframe: Keyframe): WireFrame {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(keyframe)) {
    if (value == null || RESERVED.has(key)) continue;
    values[kebab(key)] = String(value);
  }
  const { offset, easing, composite } = keyframe;
  if (offset != null && typeof offset !== "number")
    throw new TypeError("Keyframe offsets must be numbers.");
  return {
    offset: offset ?? null,
    easing: typeof easing === "string" ? easing : "linear",
    composite: typeof composite === "string" ? composite : "auto",
    values,
  };
}

function listOf(value: unknown): Array<unknown> {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function spacedOffset(index: number, count: number): number {
  return count === 1 ? 1 : index / (count - 1);
}

function indexedFrames(keyframes: Keyframe): Array<WireFrame> {
  const byOffset = new Map<number, WireFrame>();
  for (const [key, raw] of Object.entries(keyframes)) {
    if (raw == null || RESERVED.has(key)) continue;
    const values = listOf(raw);
    for (const [index, value] of values.entries()) {
      const at = spacedOffset(index, values.length);
      const frame = byOffset.get(at) ?? frameOf({});
      frame.values[kebab(key)] = String(value);
      byOffset.set(at, frame);
    }
  }
  const offsets = listOf(keyframes.offset);
  const easings = listOf(keyframes.easing);
  const ordered = [...byOffset].toSorted(([a], [b]) => a - b);
  for (const [index, [at, frame]] of ordered.entries()) {
    const offset = offsets[index];
    const easing = easings[index % Math.max(1, easings.length)];
    frame.offset = typeof offset === "number" ? offset : at;
    if (typeof easing === "string") frame.easing = easing;
    if (typeof keyframes.composite === "string")
      frame.composite = keyframes.composite;
  }
  return ordered.map(([, frame]) => frame);
}

function framesOf(keyframes: unknown): Array<WireFrame> {
  if (keyframes == null) return [];
  if (Array.isArray(keyframes)) {
    const out: Array<WireFrame> = [];
    for (const keyframe of keyframes) {
      if (typeof keyframe !== "object" || keyframe == null)
        throw new TypeError("Keyframes must be objects.");
      out.push(frameOf(keyframe as Keyframe));
    }
    return out;
  }
  if (typeof keyframes !== "object")
    throw new TypeError("Keyframes must be an object or an array.");
  return indexedFrames(keyframes as Keyframe);
}

const COMPOSITES: Array<CompositeOperation> = ["replace", "add", "accumulate"];

function compositeOf(value: unknown): CompositeOperation {
  const found = COMPOSITES.find((composite) => composite === value);
  if (found != null) return found;
  throw new TypeError(
    `The provided value '${String(value)}' is not a valid enum value of type CompositeOperation.`,
  );
}

function timingOf(options: unknown): Partial<Record<string, unknown>> {
  if (typeof options === "number") return { duration: options };
  if (typeof options !== "object" || options == null) return {};
  const out: Partial<Record<string, unknown>> = {};
  for (const key of TIMING_KEYS) {
    const value: unknown = Reflect.get(options, key);
    if (value !== undefined) out[key] = encode(value);
  }
  return out;
}

function timingFrom(wire: WireTiming): Timing {
  const duration = decode(wire.duration) ?? 0;
  return {
    delay: decode(wire.delay) ?? 0,
    endDelay: decode(wire.endDelay) ?? 0,
    fill: wire.fill,
    iterationStart: decode(wire.iterationStart) ?? 0,
    iterations: decode(wire.iterations) ?? 1,
    duration,
    direction: wire.direction,
    easing: wire.easing,
  };
}

const DEFAULT_TIMING: Timing = {
  delay: 0,
  endDelay: 0,
  fill: "auto",
  iterationStart: 0,
  iterations: 1,
  duration: "auto",
  direction: "normal",
  easing: "linear",
};

function ignore(): void {}

class Deferred<T> {
  private resolver: (value: T) => void = ignore;
  private rejecter: (reason: unknown) => void = ignore;
  readonly promise: Promise<T>;
  isSettled = false;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolver = resolve;
      this.rejecter = reject;
    });
    void Promise.allSettled([this.promise]);
  }

  resolve(value: T): void {
    if (this.isSettled) return;
    this.isSettled = true;
    this.resolver(value);
  }

  reject(reason: unknown): void {
    if (this.isSettled) return;
    this.isSettled = true;
    this.rejecter(reason);
  }
}

const wrappers = new Map<number, WeakRef<SNAnimation> | SNAnimation>();

function remember(animation: SNAnimation, id: number): void {
  wrappers.set(
    id,
    typeof WeakRef === "function" ? new WeakRef(animation) : animation,
  );
}

function wrapperOf(id: number): SNAnimation | undefined {
  const entry = wrappers.get(id);
  const found = entry instanceof SNAnimation ? entry : entry?.deref();
  if (entry != null && found == null) wrappers.delete(id);
  return found;
}

class AnimationTimeline {
  get currentTime(): number | null {
    const result = call({ op: "time" }) as { now: number };
    return result.now;
  }

  get duration(): number | null {
    return null;
  }
}

class DocumentTimeline extends AnimationTimeline {}

const documentTimeline = new DocumentTimeline();

class AnimationEffect {
  getTiming(): Timing {
    return { ...DEFAULT_TIMING };
  }
}

class KeyframeEffect extends AnimationEffect {
  private element: SNElement | null;
  private frames: Array<WireFrame>;
  private timing: Partial<Record<string, unknown>>;
  private localComposite: CompositeOperation = "replace";
  owner: SNAnimation | null = null;
  readonly pseudoElement = null;

  constructor(target: SNElement | null, keyframes: unknown, options?: unknown) {
    super();
    this.element = target;
    this.frames = framesOf(keyframes);
    this.timing = timingOf(options);
    if (typeof options !== "object" || options == null) return;
    const composite: unknown = Reflect.get(options, "composite");
    if (composite != null) this.localComposite = compositeOf(composite);
  }

  private bound(): number | null {
    return this.owner?.coreId ?? null;
  }

  get composite(): CompositeOperation {
    const id = this.bound();
    return (id == null ? null : stateOf(id)?.composite) ?? this.localComposite;
  }

  set composite(composite: CompositeOperation) {
    this.localComposite = compositeOf(composite);
    const id = this.bound();
    if (id != null) call({ op: "composite", id, value: this.localComposite });
  }

  get target(): SNElement | null {
    return this.element;
  }

  set target(target: SNElement | null) {
    this.element = target;
  }

  wire(): {
    target: number | null;
    frames: Array<WireFrame>;
    timing: Partial<Record<string, unknown>>;
    composite: CompositeOperation;
  } {
    return {
      target: this.element?.nodeId ?? null,
      frames: this.frames,
      timing: this.timing,
      composite: this.localComposite,
    };
  }

  override getTiming(): Timing {
    const id = this.bound();
    const state = id == null ? null : stateOf(id);
    if (state == null) {
      const local = { ...DEFAULT_TIMING };
      for (const [key, value] of Object.entries(this.timing))
        Reflect.set(local, key, decode(value as Wire) ?? value);
      return local;
    }
    return timingFrom(state.timing);
  }

  getComputedTiming(): ComputedTiming {
    const id = this.bound();
    const state = id == null ? null : stateOf(id);
    const timing = this.getTiming();
    if (state == null) {
      const duration =
        typeof timing.duration === "number" ? timing.duration : 0;
      const activeDuration = duration * timing.iterations;
      return {
        ...timing,
        duration,
        activeDuration,
        endTime: Math.max(timing.delay + activeDuration + timing.endDelay, 0),
        localTime: null,
        progress: null,
        currentIteration: null,
      };
    }
    return {
      ...timing,
      activeDuration: decode(state.computed.activeDuration) ?? 0,
      endTime: decode(state.computed.endTime) ?? 0,
      localTime: decode(state.computed.localTime),
      progress: decode(state.computed.progress),
      currentIteration: decode(state.computed.currentIteration),
    };
  }

  updateTiming(timing: Partial<Timing> = {}): void {
    const next = timingOf(timing);
    const id = this.bound();
    if (id == null) {
      Object.assign(this.timing, next);
      return;
    }
    call({ op: "timing", id, value: next });
  }

  getKeyframes(): Array<Record<string, unknown>> {
    const id = this.bound();
    const frames =
      id == null
        ? this.frames.map((frame) => ({
            ...frame,
            computedOffset: frame.offset,
          }))
        : (call({ op: "keyframes", id }) as Array<
            WireFrame & { computedOffset: number }
          >);
    return frames.map((frame) => {
      const out: Record<string, unknown> = {
        offset: frame.offset,
        computedOffset: frame.computedOffset,
        easing: frame.easing,
        composite: frame.composite,
      };
      for (const [name, value] of Object.entries(frame.values))
        out[camel(name)] = value;
      return out;
    });
  }

  setKeyframes(keyframes: unknown): void {
    this.frames = framesOf(keyframes);
    const id = this.bound();
    if (id != null) call({ op: "frames", id, value: this.frames });
  }
}

type CompositeOperation = "replace" | "add" | "accumulate";

class AnimationPlaybackEvent extends Event {
  readonly currentTime: number | null;
  readonly timelineTime: number | null;

  constructor(
    type: string,
    init: { currentTime?: number | null; timelineTime?: number | null } = {},
  ) {
    super(type);
    this.currentTime = init.currentTime ?? null;
    this.timelineTime = init.timelineTime ?? null;
  }
}

class AnimationEvent extends Event {
  readonly animationName: string;
  readonly elapsedTime: number;
  readonly pseudoElement: string;

  constructor(
    type: string,
    init: {
      animationName?: string;
      elapsedTime?: number;
      pseudoElement?: string;
      bubbles?: boolean;
      cancelable?: boolean;
    } = {},
  ) {
    super(type, init);
    this.animationName = init.animationName ?? "";
    this.elapsedTime = init.elapsedTime ?? 0;
    this.pseudoElement = init.pseudoElement ?? "";
  }
}

class TransitionEvent extends Event {
  readonly propertyName: string;
  readonly elapsedTime: number;
  readonly pseudoElement: string;

  constructor(
    type: string,
    init: {
      propertyName?: string;
      elapsedTime?: number;
      pseudoElement?: string;
      bubbles?: boolean;
      cancelable?: boolean;
    } = {},
  ) {
    super(type, init);
    this.propertyName = init.propertyName ?? "";
    this.elapsedTime = init.elapsedTime ?? 0;
    this.pseudoElement = init.pseudoElement ?? "";
  }
}

class SNAnimation extends EventTarget {
  private currentEffect: AnimationEffect | null;
  private finishedDeferred = new Deferred<SNAnimation>();
  private readyDeferred = new Deferred<SNAnimation>();
  coreId: number | null = null;
  id = "";
  onfinish: Handler = null;
  oncancel: Handler = null;
  onremove: Handler = null;
  readonly timeline: AnimationTimeline | null;

  constructor(
    effect: AnimationEffect | null = null,
    timeline: AnimationTimeline | null = documentTimeline,
  ) {
    super();
    this.currentEffect = effect;
    this.timeline = timeline;
    this.readyDeferred.resolve(this);
    if (effect instanceof KeyframeEffect) effect.owner = this;
  }

  private state(): State | null {
    return this.coreId == null ? null : stateOf(this.coreId);
  }

  private ensureCore(shouldPlay: boolean): number | null {
    if (this.coreId != null) return this.coreId;
    if (!(this.currentEffect instanceof KeyframeEffect)) return null;
    const wire = this.currentEffect.wire();
    const state = call({ op: "animate", play: shouldPlay, ...wire }) as State;
    this.bind(state.id);
    return state.id;
  }

  private act(op: string, value?: unknown): State | null {
    const id = this.ensureCore(false);
    if (id == null) return null;
    const state = call({ op, id, value: encode(value) }) as State | null;
    if (state != null) this.refresh(state);
    return state;
  }

  bind(id: number): void {
    this.coreId = id;
    remember(this, id);
  }

  refresh(state: State): void {
    if (state.pending && this.readyDeferred.isSettled)
      this.readyDeferred = new Deferred();
    if (state.playState !== "finished" && this.finishedDeferred.isSettled)
      this.finishedDeferred = new Deferred();
  }

  get effect(): AnimationEffect | null {
    return this.currentEffect;
  }

  set effect(effect: AnimationEffect | null) {
    if (effect === this.currentEffect) return;
    if (effect == null && this.coreId != null) this.act("detach");
    this.currentEffect = effect;
  }

  get playState(): AnimationPlayState {
    return this.state()?.playState ?? "idle";
  }

  get pending(): boolean {
    return this.state()?.pending ?? false;
  }

  get replaceState(): AnimationReplaceState {
    return this.state()?.replaceState ?? "active";
  }

  get currentTime(): number | null {
    const state = this.state();
    return state == null ? null : decode(state.currentTime);
  }

  set currentTime(value: number | null) {
    this.act("currentTime", value);
  }

  get startTime(): number | null {
    const state = this.state();
    return state == null ? null : decode(state.startTime);
  }

  set startTime(value: number | null) {
    this.act("startTime", value);
  }

  get playbackRate(): number {
    const state = this.state();
    return state == null ? 1 : (decode(state.playbackRate) ?? 1);
  }

  set playbackRate(value: number) {
    this.act("playbackRate", value);
  }

  get finished(): Promise<SNAnimation> {
    const state = this.state();
    if (state != null) this.refresh(state);
    return this.finishedDeferred.promise;
  }

  get ready(): Promise<SNAnimation> {
    const state = this.state();
    if (state != null) this.refresh(state);
    return this.readyDeferred.promise;
  }

  play(): void {
    this.ensureCore(false);
    this.act("play");
  }

  pause(): void {
    this.act("pause");
  }

  reverse(): void {
    this.act("reverse");
  }

  finish(): void {
    this.act("finish");
  }

  cancel(): void {
    if (this.coreId != null) this.act("cancel");
  }

  persist(): void {
    this.act("persist");
  }

  updatePlaybackRate(rate: number): void {
    this.act("updatePlaybackRate", rate);
  }

  commitStyles(): void {
    const effect = this.currentEffect;
    const target = effect instanceof KeyframeEffect ? effect.target : null;
    const host = nativeHost();
    if (target == null || host?.computed == null) return;
    const names = new Set<string>();
    for (const frame of (effect as KeyframeEffect).getKeyframes())
      for (const key of Object.keys(frame))
        if (!["offset", "computedOffset", "easing", "composite"].includes(key))
          names.add(kebab(key));
    for (const name of names) {
      const value = host.computed(target.nodeId, name);
      if (value != null) target.style.setProperty(name, value);
    }
  }

  settleFinished(): void {
    this.finishedDeferred.resolve(this);
  }

  abortFinished(): void {
    this.finishedDeferred.reject(
      new DOMException("The animation was canceled.", "AbortError"),
    );
    this.finishedDeferred = new Deferred();
  }

  settleReady(): void {
    this.readyDeferred.resolve(this);
  }

  abortReady(): void {
    this.readyDeferred.reject(
      new DOMException("The animation was canceled.", "AbortError"),
    );
    this.readyDeferred = new Deferred();
    this.readyDeferred.resolve(this);
  }
}

class CSSAnimation extends SNAnimation {
  readonly animationName: string;

  constructor(effect: AnimationEffect | null, name: string) {
    super(effect);
    this.animationName = name;
  }
}

class CSSTransition extends SNAnimation {
  readonly transitionProperty: string;

  constructor(effect: AnimationEffect | null, property: string) {
    super(effect);
    this.transitionProperty = property;
  }
}

function wrap(effect: KeyframeEffect, state: State): SNAnimation {
  if (state.kind === "css-animation")
    return new CSSAnimation(effect, state.name);
  if (state.kind === "css-transition")
    return new CSSTransition(effect, state.name);
  return new SNAnimation(effect);
}

function adopt(state: State): SNAnimation {
  const existing = wrapperOf(state.id);
  if (existing != null) return existing;
  const target = state.target == null ? null : elementById(state.target);
  const animation = wrap(new KeyframeEffect(target ?? null, null), state);
  animation.bind(state.id);
  animation.refresh(state);
  if (state.playState === "finished") animation.settleFinished();
  return animation;
}

function deliver(event: WireEvent): void {
  if (
    event.type.startsWith("transition") ||
    event.type.startsWith("animation")
  ) {
    const target = event.target == null ? null : elementById(event.target);
    if (target == null) return;
    const init = {
      bubbles: true,
      elapsedTime: event.elapsedTime,
      pseudoElement: "",
    };
    const dom = event.type.startsWith("transition")
      ? new TransitionEvent(event.type, { ...init, propertyName: event.name })
      : new AnimationEvent(event.type, { ...init, animationName: event.name });
    dom.isTrusted = true;
    dispatch(target, dom);
    return;
  }
  const animation = wrapperOf(event.id);
  if (animation == null) return;
  const playback = (): AnimationPlaybackEvent => {
    const out = new AnimationPlaybackEvent(event.type, {
      currentTime: decode(event.currentTime),
      timelineTime: event.timelineTime,
    });
    out.isTrusted = true;
    return out;
  };
  switch (event.type) {
    case "ready": {
      animation.settleReady();
      break;
    }
    case "abort": {
      animation.abortReady();
      break;
    }
    case "finish": {
      animation.settleFinished();
      dispatch(animation, playback());
      break;
    }
    case "cancel": {
      animation.abortFinished();
      dispatch(animation, playback());
      break;
    }
    case "remove": {
      dispatch(animation, playback());
      break;
    }
    default: {
      break;
    }
  }
}

export function pumpEvents(): void {
  pump.isQueued = false;
  if (nativeHost()?.animations == null) return;
  const events = call({ op: "events" }) as Array<WireEvent>;
  for (const event of events) deliver(event);
}

export function stepAnimations(time: number): void {
  call({ op: "tick", time });
  pumpEvents();
}

export function setTimelineClock(time: number | null, offset = 0): void {
  call({ op: "clock", time, offset });
}

function animate(
  element: SNElement,
  keyframes: unknown,
  options: unknown,
): SNAnimation {
  const effect = new KeyframeEffect(element, keyframes, options);
  const animation = new SNAnimation(effect);
  if (typeof options === "object" && options != null) {
    const id: unknown = Reflect.get(options, "id");
    if (typeof id === "string") animation.id = id;
  }
  const state = call({ op: "animate", play: true, ...effect.wire() }) as State;
  animation.bind(state.id);
  animation.refresh(state);
  return animation;
}

function list(scope: SNElement | null, isSubtree: boolean): Array<SNAnimation> {
  if (nativeHost()?.animations == null) return [];
  const states = call({
    op: "list",
    target: scope?.nodeId ?? null,
    subtree: isSubtree,
  }) as Array<State>;
  return states.map((state) => adopt(state));
}

export function installAnimations(): Record<string, unknown> {
  setAnimator({ animate, list });
  Object.defineProperty(document, "timeline", {
    value: documentTimeline,
    configurable: true,
  });
  const host = nativeHost();
  if (host != null) host.animationEvents = pumpEvents;
  return {
    Animation: SNAnimation,
    AnimationEffect,
    KeyframeEffect,
    AnimationTimeline,
    DocumentTimeline,
    CSSAnimation,
    CSSTransition,
    AnimationEvent,
    TransitionEvent,
    AnimationPlaybackEvent,
  };
}

withEventHandlers(SNAnimation);
