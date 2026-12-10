import {
  document,
  elementById,
  flush,
  nativeHost,
  setAnimator,
  slots,
  SNDocument,
  SNElement,
} from "#renderer";
import {
  dispatch,
  DOMException,
  Event,
  EventTarget,
  withEventHandlers,
} from "#web/events";
import {
  cssNamespace,
  CSSNumericValue,
  CSSStyleValue,
  CSSUnitValue,
  percent,
} from "./typed-om.ts";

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
  timeline: "document" | "scroll";
  range: [number, number] | null;
  computed: {
    duration: Wire;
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
type Numberish = number | CSSUnitValue;
type ComputedTiming = Omit<Timing, "duration"> & {
  duration: Numberish;
  activeDuration: Numberish;
  endTime: Numberish;
  localTime: Numberish | null;
  progress: number | null;
  currentIteration: number | null;
};
type TimelineWire =
  | { type: "scroll"; source: number | null; axis: ScrollAxis }
  | { type: "view"; subject: number; axis: ScrollAxis; inset: string };
type ScrollAxis = "block" | "inline" | "x" | "y";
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

function fail(error: string, context: string): never {
  const split = error.indexOf(": ");
  const name = error.slice(0, split);
  const message = `${context}${error.slice(split + 2)}`;
  if (name === "TypeError") throw new TypeError(message);
  throw new DOMException(message, name);
}

function executing(method: string, owner: string): string {
  return `Failed to execute '${method}' on '${owner}': `;
}

function setting(property: string): string {
  return `Failed to set the '${property}' property on 'Animation': `;
}

function finiteOf(value: unknown, context: string): number {
  const number = Number(value);
  if (!Number.isFinite(number))
    throw new TypeError(`${context}The provided double value is non-finite.`);
  return number;
}

const creating = { context: "Failed to construct 'KeyframeEffect': " };

const pump = { isQueued: false };

function call(body: Record<string, unknown>, context = ""): unknown {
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
  if (isFailure(result)) fail(result.error, context);
  return result;
}

function stateOf(id: number): State | null {
  return call({ op: "state", id }) as State | null;
}

function scale(state: State): number {
  return (state.range?.[1] ?? 100) / 100;
}

function timeOf(state: State, value: Wire): Numberish | null {
  const time = decode(value);
  if (time == null || state.timeline === "document") return time;
  return percent(time * scale(state));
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

const FRAME_COMPOSITES = new Set(["replace", "add", "accumulate", "auto"]);

function offsetOf(value: unknown, context: string): number | null {
  if (value == null) return null;
  if (typeof value !== "number")
    throw new TypeError(
      `${context}timeline offset must be of the form [timeline-range-name] <percentage>`,
    );
  return value;
}

function frameCompositeOf(
  value: unknown,
  owner: string,
  context: string,
): string {
  if (value == null) return "auto";
  const text = String(value);
  if (FRAME_COMPOSITES.has(text)) return text;
  throw new TypeError(
    `${context}Failed to read the 'composite' property from '${owner}': The provided value '${text}' is not a valid enum value of type CompositeOperationOrAuto.`,
  );
}

function frameOf(keyframe: Keyframe, context: string): WireFrame {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(keyframe)) {
    if (value == null || RESERVED.has(key)) continue;
    values[kebab(key)] = String(value);
  }
  const { offset, easing, composite } = keyframe;
  return {
    offset: offsetOf(offset, context),
    easing: easing == null ? "linear" : String(easing),
    composite: frameCompositeOf(composite, "BaseKeyframe", context),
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

function indexedFrames(keyframes: Keyframe, context: string): Array<WireFrame> {
  const composites = listOf(keyframes.composite).map((value) =>
    frameCompositeOf(value, "BasePropertyIndexedKeyframe", context),
  );
  const byOffset = new Map<number, WireFrame>();
  for (const [key, raw] of Object.entries(keyframes)) {
    if (raw == null || RESERVED.has(key)) continue;
    const values = listOf(raw);
    for (const [index, value] of values.entries()) {
      const at = spacedOffset(index, values.length);
      const frame = byOffset.get(at) ?? frameOf({}, context);
      frame.values[kebab(key)] = String(value);
      byOffset.set(at, frame);
    }
  }
  const offsets = listOf(keyframes.offset).map((value) =>
    offsetOf(value, context),
  );
  const easings = listOf(keyframes.easing);
  const ordered = [...byOffset].toSorted(([a], [b]) => a - b);
  for (const [index, [at, frame]] of ordered.entries()) {
    const easing = easings[index % Math.max(1, easings.length)];
    const composite = composites[index % Math.max(1, composites.length)];
    frame.offset = offsets[index] ?? at;
    if (easing != null) frame.easing = String(easing);
    if (composite != null) frame.composite = composite;
  }
  return ordered.map(([, frame]) => frame);
}

function framesOf(keyframes: unknown, context: string): Array<WireFrame> {
  if (keyframes == null) return [];
  if (typeof keyframes !== "object")
    throw new TypeError(`${context}parameter 1 is not of type 'object'.`);
  if (!Array.isArray(keyframes))
    return indexedFrames(keyframes as Keyframe, context);
  const out: Array<WireFrame> = [];
  for (const keyframe of keyframes as Array<unknown>) {
    if (keyframe != null && typeof keyframe !== "object")
      throw new TypeError(
        `${context}Keyframes must be objects, or null or undefined`,
      );
    out.push(frameOf((keyframe ?? {}) as Keyframe, context));
  }
  return out;
}

const COMPOSITES: Array<CompositeOperation> = ["replace", "add", "accumulate"];

function compositeOf(value: unknown): CompositeOperation | null {
  return COMPOSITES.find((composite) => composite === String(value)) ?? null;
}

const NUMERIC_TIMING = new Set([
  "delay",
  "endDelay",
  "iterationStart",
  "iterations",
]);

function timingOf(options: unknown): Partial<Record<string, unknown>> {
  if (typeof options === "number") return { duration: encode(options) };
  if (typeof options !== "object" || options == null) return {};
  const out: Partial<Record<string, unknown>> = {};
  for (const key of TIMING_KEYS) {
    const value: unknown = Reflect.get(options, key);
    if (value === undefined) continue;
    const isNumeric =
      NUMERIC_TIMING.has(key) ||
      (key === "duration" && typeof value !== "string");
    out[key] = isNumeric ? encode(Number(value)) : String(value);
  }
  return out;
}

function validate(
  frames: Array<WireFrame>,
  timing: Partial<Record<string, unknown>>,
  context: string,
): void {
  call({ op: "validate", frames, timing }, context);
}

function timingFrom(wire: WireTiming): Timing {
  const duration =
    wire.duration === "auto" ? "auto" : (decode(wire.duration) ?? 0);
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
  get currentTime(): Numberish | null {
    const result = call({ op: "time" }) as { now: number };
    return result.now;
  }

  get duration(): Numberish | null {
    return null;
  }
}

class DocumentTimeline extends AnimationTimeline {}

const documentTimeline = new DocumentTimeline();

const AXES: Array<ScrollAxis> = ["block", "inline", "x", "y"];
const LENGTH = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:%|[a-z]+)$/i;

function axisOf(value: unknown, name: string): ScrollAxis {
  if (value === undefined) return "block";
  const found = AXES.find((axis) => axis === String(value));
  if (found != null) return found;
  throw new TypeError(
    `Failed to construct '${name}': Failed to read the 'axis' property from '${name}Options': The provided value '${String(value)}' is not a valid enum value of type ScrollAxis.`,
  );
}

function isInsetPart(part: unknown): boolean {
  if (part instanceof CSSUnitValue) return part.unit !== "number";
  return (
    part === "auto" ||
    (typeof part === "string" && (part === "0" || LENGTH.test(part)))
  );
}

function insetOf(value: unknown): string {
  if (value === undefined) return "auto";
  const parts: Array<unknown> = Array.isArray(value)
    ? value
    : String(value).trim().split(/\s+/);
  if (
    parts.length === 0 ||
    parts.length > 2 ||
    parts.some((part) => !isInsetPart(part))
  )
    throw new TypeError("Failed to construct 'ViewTimeline': Invalid inset");
  return parts.map(String).join(" ");
}

function option(options: unknown, key: string): unknown {
  return typeof options === "object" && options != null
    ? (Reflect.get(options, key) as unknown)
    : undefined;
}

class ScrollTimeline extends AnimationTimeline {
  private readonly scroller: SNElement | null;
  private readonly scrollAxis: ScrollAxis;

  constructor(options: unknown = {}) {
    super();
    const source = option(options, "source");
    this.scroller =
      source === undefined
        ? document.scrollingElement
        : (source as SNElement | null);
    this.scrollAxis = axisOf(option(options, "axis"), "ScrollTimeline");
  }

  get source(): SNElement | null {
    return this.scroller;
  }

  get axis(): ScrollAxis {
    return this.scrollAxis;
  }

  protected query(): {
    time: number | null;
    source?: number | null;
    start?: number;
    end?: number;
  } {
    return call({ op: "timeline", ...this.wire() }) as { time: number | null };
  }

  override get currentTime(): CSSUnitValue | null {
    const { time } = this.query();
    return time == null ? null : percent(time);
  }

  override get duration(): CSSUnitValue {
    return percent(100);
  }

  wire(): TimelineWire {
    return {
      type: "scroll",
      source: slots(this.scroller)?.nodeId ?? null,
      axis: this.scrollAxis,
    };
  }
}

class ViewTimeline extends ScrollTimeline {
  private readonly element: SNElement;
  private readonly inset: string;

  constructor(...args: Array<unknown>) {
    const prefix = "Failed to construct 'ViewTimeline': ";
    if (args.length === 0)
      throw new TypeError(`${prefix}1 argument required, but only 0 present.`);
    const [options] = args;
    super({
      source: null,
      axis: axisOf(option(options, "axis"), "ViewTimeline"),
    });
    const subject = option(options, "subject");
    if (subject === undefined)
      throw new TypeError(`${prefix}Missing subject in ViewTimelineOptions`);
    if (
      typeof subject !== "object" ||
      subject == null ||
      !(subject instanceof SNElement)
    )
      throw new TypeError(
        `${prefix}Failed to read the 'subject' property from 'ViewTimelineOptions': Failed to convert value to 'Element'.`,
      );
    this.element = subject;
    this.inset = insetOf(option(options, "inset"));
  }

  get subject(): SNElement {
    return this.element;
  }

  override get source(): SNElement | null {
    const { source } = this.query();
    return source == null ? null : (elementById(source) ?? null);
  }

  get startOffset(): CSSUnitValue {
    return new CSSUnitValue(this.query().start ?? 0, "px");
  }

  get endOffset(): CSSUnitValue {
    return new CSSUnitValue(this.query().end ?? 0, "px");
  }

  override wire(): TimelineWire {
    return {
      type: "view",
      subject: slots(this.element).nodeId,
      axis: this.axis,
      inset: this.inset,
    };
  }
}

function rangeOf(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  const name = option(value, "rangeName");
  const offset = option(value, "offset");
  return [name ?? "", offset == null ? "" : String(offset)]
    .filter((part) => part !== "")
    .join(" ");
}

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
    const { context } = creating;
    this.element = target;
    this.frames = framesOf(keyframes, context);
    this.timing = timingOf(options);
    const composite = option(options, "composite");
    if (composite !== undefined) {
      const found = compositeOf(composite);
      if (found == null)
        throw new TypeError(
          `${context}Failed to read the 'composite' property from 'KeyframeEffectOptions': The provided value '${String(composite)}' is not a valid enum value of type CompositeOperation.`,
        );
      this.localComposite = found;
    }
    validate(this.frames, this.timing, context);
  }

  private bound(): number | null {
    return this.owner?.coreId ?? null;
  }

  get composite(): CompositeOperation {
    const id = this.bound();
    return (id == null ? null : stateOf(id)?.composite) ?? this.localComposite;
  }

  set composite(composite: CompositeOperation) {
    const found = compositeOf(composite);
    if (found == null) return;
    this.localComposite = found;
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
      target: slots(this.element)?.nodeId ?? null,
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
    const specified = this.getTiming();
    const timing = {
      ...specified,
      fill: specified.fill === "auto" ? "none" : specified.fill,
    } satisfies Timing;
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
      duration: timeOf(state, state.computed.duration) ?? 0,
      activeDuration: timeOf(state, state.computed.activeDuration) ?? 0,
      endTime: timeOf(state, state.computed.endTime) ?? 0,
      localTime: timeOf(state, state.computed.localTime),
      progress: decode(state.computed.progress),
      currentIteration: decode(state.computed.currentIteration),
    };
  }

  updateTiming(timing: Partial<Timing> = {}): void {
    const context = executing("updateTiming", "AnimationEffect");
    const next = timingOf(timing);
    const id = this.bound();
    if (id == null) {
      validate(this.frames, { ...this.timing, ...next }, context);
      Object.assign(this.timing, next);
      return;
    }
    call({ op: "timing", id, value: next }, context);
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
    const context = executing("setKeyframes", "KeyframeEffect");
    const frames = framesOf(keyframes, context);
    const id = this.bound();
    if (id == null) validate(frames, this.timing, context);
    else call({ op: "frames", id, value: frames }, context);
    this.frames = frames;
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
  range: { rangeStart?: string; rangeEnd?: string } = {};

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

  private ensureCore(context: string): number | null {
    if (this.coreId != null) return this.coreId;
    if (!(this.currentEffect instanceof KeyframeEffect)) return null;
    const state = call(
      {
        op: "animate",
        play: false,
        ...this.currentEffect.wire(),
        ...this.timelineWire(),
      },
      context,
    ) as State;
    this.bind(state.id);
    return state.id;
  }

  private act(op: string, context: string, value?: unknown): State | null {
    const id = this.ensureCore(context);
    if (id == null) return null;
    const state = call(
      { op, id, value: encode(value) },
      context,
    ) as State | null;
    if (state != null) this.refresh(state);
    return state;
  }

  private coreTime(value: Numberish | null, name: string): number | null {
    if (value == null) return null;
    if (!(value instanceof CSSUnitValue)) finiteOf(value, setting(name));
    const state = this.state();
    const isProgress =
      state?.timeline === "scroll" || this.timeline instanceof ScrollTimeline;
    if (value instanceof CSSUnitValue) {
      if (!isProgress || value.unit !== "percent")
        throw new TypeError(
          `Failed to set the '${name}' property on 'Animation': Invalid ${name}. CSSNumericValue must be either a number or a time value for time based animations.`,
        );
      return value.value / (state == null ? 1 : scale(state));
    }
    if (isProgress)
      throw new TypeError(
        `Failed to set the '${name}' property on 'Animation': Invalid ${name}. Setting ${name} using absolute time values is not supported for progress based animations.`,
      );
    return value;
  }

  timelineWire(): Record<string, unknown> {
    return this.timeline instanceof ScrollTimeline
      ? { timeline: this.timeline.wire(), ...this.range }
      : {};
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
    if (effect == null && this.coreId != null) this.act("detach", "");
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

  get currentTime(): Numberish | null {
    const state = this.state();
    return state == null ? null : timeOf(state, state.currentTime);
  }

  set currentTime(value: Numberish | null) {
    this.act(
      "currentTime",
      setting("currentTime"),
      this.coreTime(value, "currentTime"),
    );
  }

  get startTime(): Numberish | null {
    const state = this.state();
    if (state == null || state.timeline === "document")
      return state == null ? null : decode(state.startTime);
    return state.startTime == null || state.range == null
      ? null
      : percent(state.range[0]);
  }

  set startTime(value: Numberish | null) {
    this.act(
      "startTime",
      setting("startTime"),
      this.coreTime(value, "startTime"),
    );
  }

  get playbackRate(): number {
    const state = this.state();
    return state == null ? 1 : (decode(state.playbackRate) ?? 1);
  }

  set playbackRate(value: number) {
    const context = setting("playbackRate");
    this.act("playbackRate", context, finiteOf(value, context));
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
    this.act("play", executing("play", "Animation"));
  }

  pause(): void {
    this.act("pause", executing("pause", "Animation"));
  }

  reverse(): void {
    this.act("reverse", executing("reverse", "Animation"));
  }

  finish(): void {
    this.act("finish", executing("finish", "Animation"));
  }

  cancel(): void {
    if (this.coreId != null) this.act("cancel", "");
  }

  persist(): void {
    this.act("persist", "");
  }

  updatePlaybackRate(rate: number): void {
    const context = executing("updatePlaybackRate", "Animation");
    this.act("updatePlaybackRate", context, finiteOf(rate, context));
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
      const value = host.computed(slots(target).nodeId, name);
      if (value != null) target.style.setProperty(name, value);
    }
  }

  settleFinished(): void {
    this.finishedDeferred.resolve(this);
  }

  abortFinished(): void {
    this.finishedDeferred.reject(
      new DOMException("The user aborted a request.", "AbortError"),
    );
    this.finishedDeferred = new Deferred();
  }

  settleReady(): void {
    this.readyDeferred.resolve(this);
  }

  abortReady(): void {
    this.readyDeferred.reject(
      new DOMException("The user aborted a request.", "AbortError"),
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
  const context = executing("animate", "Element");
  creating.context = context;
  let effect: KeyframeEffect;
  try {
    effect = new KeyframeEffect(element, keyframes, options);
  } finally {
    creating.context = "Failed to construct 'KeyframeEffect': ";
  }
  const timeline = option(options, "timeline");
  const animation = new SNAnimation(
    effect,
    timeline instanceof AnimationTimeline ? timeline : documentTimeline,
  );
  const id = option(options, "id");
  if (typeof id === "string") animation.id = id;
  const rangeStart = rangeOf(option(options, "rangeStart"));
  const rangeEnd = rangeOf(option(options, "rangeEnd"));
  if (rangeStart != null) animation.range.rangeStart = rangeStart;
  if (rangeEnd != null) animation.range.rangeEnd = rangeEnd;
  const state = call(
    {
      op: "animate",
      play: true,
      ...effect.wire(),
      ...animation.timelineWire(),
    },
    context,
  ) as State;
  animation.bind(state.id);
  animation.refresh(state);
  return animation;
}

function list(scope: SNElement | null, isSubtree: boolean): Array<SNAnimation> {
  if (nativeHost()?.animations == null) return [];
  const states = call({
    op: "list",
    target: slots(scope)?.nodeId ?? null,
    subtree: isSubtree,
  }) as Array<State>;
  return states.map((state) => adopt(state));
}

export function installAnimations(): Record<string, unknown> {
  setAnimator({ animate, list });
  Object.defineProperty(SNDocument.prototype, "timeline", {
    configurable: true,
    enumerable: true,
    get: () => documentTimeline,
  });
  const host = nativeHost();
  if (host != null) host.animationEvents = pumpEvents;
  return {
    Animation: SNAnimation,
    AnimationEffect,
    KeyframeEffect,
    AnimationTimeline,
    DocumentTimeline,
    ScrollTimeline,
    ViewTimeline,
    CSSStyleValue,
    CSSNumericValue,
    CSSUnitValue,
    CSS: cssNamespace(
      (name, value) =>
        nativeHost()?.animations != null &&
        (call(
          value === undefined
            ? { op: "supports", condition: name }
            : { op: "supports", name, value },
        ) as boolean),
    ),
    CSSAnimation,
    CSSTransition,
    AnimationEvent,
    TransitionEvent,
    AnimationPlaybackEvent,
  };
}

withEventHandlers(SNAnimation);
