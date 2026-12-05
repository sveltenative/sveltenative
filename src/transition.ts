import type { Effect } from "svelte/internal/client";
import { untrack } from "svelte";
import {
  active_effect,
  BLOCK_EFFECT,
  EFFECT_TRANSPARENT,
  loop,
  queue_micro_task,
  raf,
  REACTION_RAN,
  should_intro,
  without_reactive_context,
} from "svelte/internal/client";
import { motionTarget } from "./renderer.ts";
import { parseDeclarations } from "./tailwind/css-declarations.ts";
import { styleRules } from "./tailwind/css-rules.ts";

type Target = NonNullable<ReturnType<typeof motionTarget>>;
type Config = {
  delay?: number;
  duration?: number;
  easing?: (t: number) => number;
  css?: (t: number, u: number) => string;
  tick?: (t: number, u: number) => void;
};
type Options =
  | Config
  | ((options: { direction: "in" | "out" }) => Config)
  | undefined;
type Direction = "in" | "out" | "both";
type TransitionFunction = (
  node: object,
  params: unknown,
  options: { direction: Direction },
) => Options;
type Run = {
  abort: () => void;
  deactivate: () => void;
  reset: () => void;
  t: () => number;
};
type EffectName = keyof typeof resting;
type Values = Partial<Record<EffectName, number>>;
type Keyframe = { value: number; duration: number; curve: "move" | "linear" };

const resting = {
  opacity: 1,
  scale: 1,
  blur: 0,
  rotation: 0,
  x: 0,
  y: 0,
  brightness: 0,
};
const sequence = { trigger: 0 };
const frameLength = 1000 / 60;

function linear(t: number): number {
  return t;
}

function isEffect(name: string): name is EffectName {
  return Object.hasOwn(resting, name);
}

function point(value: unknown): { x: number; y: number } | null {
  if (value == null || typeof value !== "object") return null;
  const { x, y } = value as Record<string, unknown>;
  return typeof x === "number" && typeof y === "number" ? { x, y } : null;
}

function valuesOf(css: string): Values {
  const values: Values = {};
  const { rules } = styleRules(parseDeclarations(css), { order: 0 });
  for (const { attrs } of rules)
    for (const [name, value] of Object.entries(attrs)) {
      const pair = point(value);
      if (pair != null && name === "offset") {
        values.x = pair.x;
        values.y = pair.y;
      } else if (pair != null && name === "scale" && pair.x === pair.y)
        values.scale = pair.x;
      else if (typeof value === "number" && isEffect(name))
        values[name] = value;
    }
  return values;
}

function tracksOf(
  frames: Array<Values>,
  step: number,
): Partial<Record<EffectName, Array<Keyframe>>> {
  const tracks: Partial<Record<EffectName, Array<Keyframe>>> = {};
  for (const name of Object.keys(resting) as Array<EffectName>) {
    if (frames.every((frame) => frame[name] == null)) continue;
    tracks[name] = frames.map((frame, index) => ({
      value: frame[name] ?? resting[name],
      duration: index === 0 ? 0 : step,
      curve: index === 0 ? "move" : "linear",
    }));
  }
  return tracks;
}

function after(milliseconds: number, callback: () => void): () => void {
  const state = { isCanceled: false };
  const start = raf.now();
  if (milliseconds > 0)
    loop((now) => {
      if (state.isCanceled) return false;
      if (now - start < milliseconds) return true;
      callback();
      return false;
    });
  else
    queue_micro_task(() => {
      if (!state.isCanceled) callback();
    });
  return () => {
    state.isCanceled = true;
  };
}

class Motion implements Run {
  readonly #target: Target;
  readonly #config: Config;
  readonly #counterpart: Run | undefined;
  readonly #t2: number;
  readonly #onBegin: () => void;
  #onFinish: () => void;
  #isAborted = false;
  #cancel: (() => void) | undefined;
  #saved: { value: unknown } | undefined;
  #abortPlay: (() => void) | undefined;
  #t: () => number;

  constructor(
    target: Target,
    config: Config | undefined,
    counterpart: Run | undefined,
    t2: number,
    onBegin: () => void,
    onFinish: () => void,
  ) {
    this.#target = target;
    this.#config = config ?? {};
    this.#counterpart = counterpart;
    this.#t2 = t2;
    this.#onBegin = onBegin;
    this.#onFinish = onFinish;
    this.#t = () => 1 - t2;
    counterpart?.deactivate();
    const { duration = 0, delay = 0 } = this.#config;
    if (duration === 0 && delay === 0) this.#start();
    else
      queue_micro_task(() => {
        this.#wait();
      });
  }

  #wait(): void {
    if (this.#isAborted) return;
    const { css, tick, delay = 0 } = this.#config;
    if (this.#t2 === 1 && this.#counterpart == null) {
      tick?.(0, 1);
      if (css != null) {
        const values = valuesOf(css(0, 1));
        this.#play([values, values], delay);
      }
    }
    this.#cancel = after(delay, () => {
      this.#start();
    });
  }

  #start(): void {
    const { duration = 0, css, tick, easing = linear } = this.#config;
    this.#onBegin();
    const from = this.#counterpart?.t() ?? 1 - this.#t2;
    this.#counterpart?.abort();
    const delta = this.#t2 - from;
    const length = duration * Math.abs(delta);
    if (length === 0) {
      this.#finish();
      return;
    }
    if (css != null) {
      const count = Math.ceil(length / frameLength);
      const frames: Array<Values> = [];
      for (let index = 0; index <= count; index++) {
        const t = from + delta * easing(index / count);
        frames.push(valuesOf(css(t, 1 - t)));
      }
      this.#play(frames, length / count);
    }
    const begin = raf.now();
    this.#t = () =>
      from + delta * easing(Math.min(raf.now() - begin, length) / length);
    const task = loop((now) => {
      if (now - begin >= length) {
        this.#finish();
        return false;
      }
      const t = this.#t();
      tick?.(t, 1 - t);
      return true;
    });
    this.#cancel = () => {
      task.abort();
    };
  }

  #finish(): void {
    const t2 = this.#t2;
    if (t2 === 1) this.#saved = undefined;
    this.#t = () => t2;
    this.#config.tick?.(t2, 1 - t2);
    this.#onFinish();
  }

  #play(frames: Array<Values>, step: number): void {
    const tracks = tracksOf(frames, step);
    if (Object.keys(tracks).length === 0) return;
    const play = (): void => {
      this.#target.set("keyframes", { ...tracks, trigger: ++sequence.trigger });
    };
    if (this.#saved != null) {
      this.#abortPlay?.();
      play();
      return;
    }
    this.#saved = { value: this.#target.get("keyframes") };
    this.#target.set("keyframes", {
      ...tracksOf(frames.slice(0, 1), 0),
      trigger: ++sequence.trigger,
    });
    const task = loop(() => {
      play();
      return false;
    });
    this.#abortPlay = () => {
      task.abort();
    };
  }

  #clear(): void {
    if (this.#saved == null) return;
    this.#target.set("keyframes", this.#saved.value);
    this.#saved = undefined;
  }

  abort(): void {
    this.#isAborted = true;
    this.#cancel?.();
    this.#abortPlay?.();
    this.#clear();
  }

  deactivate(): void {
    this.#onFinish = () => {};
  }

  reset(): void {
    if (this.#t2 === 0) this.#config.tick?.(1, 0);
  }

  t(): number {
    return this.#t();
  }
}

function animate(
  target: Target,
  options: Options,
  counterpart: Run | undefined,
  t2: number,
  onBegin: () => void,
  onFinish: () => void,
): Run {
  if (typeof options !== "function")
    return new Motion(target, options, counterpart, t2, onBegin, onFinish);
  const state: { isAborted: boolean; run?: Run } = { isAborted: false };
  queue_micro_task(() => {
    if (state.isAborted) return;
    state.run = animate(
      target,
      options({ direction: t2 === 1 ? "in" : "out" }),
      counterpart,
      t2,
      onBegin,
      onFinish,
    );
  });
  return {
    abort: () => {
      state.isAborted = true;
      state.run?.abort();
    },
    deactivate: () => state.run?.deactivate(),
    reset: () => state.run?.reset(),
    t: () => state.run?.t() ?? 1 - t2,
  };
}

function dispatch(target: Target, type: string): void {
  without_reactive_context(() => {
    target.dispatch(type);
  });
}

function owner(): Effect | null {
  let effect = active_effect;
  while (effect != null && effect.nodes == null) effect = effect.parent;
  return effect;
}

function isLocalIntro(effect: Effect): boolean {
  let block = effect.parent;
  while (block != null && (block.f & EFFECT_TRANSPARENT) !== 0) {
    block = block.parent;
    while (block != null && (block.f & BLOCK_EFFECT) === 0)
      block = block.parent;
  }
  return block == null || (block.f & REACTION_RAN) !== 0;
}

export function transition(
  direction: Direction,
  isGlobal: boolean,
  getFunction: () => TransitionFunction,
  getParams?: () => unknown,
): (node: unknown) => void {
  const isIntro = direction !== "out";
  const isOutro = direction !== "in";
  const state: {
    target: Target | null;
    options: Options;
    intro?: Run;
    outro?: Run;
  } = { target: null, options: undefined };
  const optionsOf = (target: Target): Options =>
    without_reactive_context(
      () =>
        (state.options ??= getFunction()(target.handle, getParams?.() ?? {}, {
          direction,
        })),
    );
  const manager = {
    is_global: isGlobal,
    in() {
      const { target } = state;
      if (!isIntro) {
        state.outro?.abort();
        state.outro?.reset();
        return;
      }
      if (target == null) return;
      if (!isOutro) state.intro?.abort();
      state.intro = animate(
        target,
        optionsOf(target),
        state.outro,
        1,
        () => {
          dispatch(target, "introstart");
        },
        () => {
          dispatch(target, "introend");
          state.intro?.abort();
          state.intro = state.options = undefined;
        },
      );
    },
    out(callback?: () => void) {
      const { target } = state;
      if (!isOutro || target == null) {
        callback?.();
        state.options = undefined;
        return;
      }
      state.outro = animate(
        target,
        optionsOf(target),
        state.intro,
        0,
        () => {
          dispatch(target, "outrostart");
        },
        () => {
          dispatch(target, "outroend");
          callback?.();
        },
      );
    },
    stop() {
      state.intro?.abort();
      state.outro?.abort();
    },
  };
  const effect = owner();
  if (effect?.nodes != null) (effect.nodes.t ??= []).push(manager);
  const isPlaying =
    isIntro &&
    should_intro &&
    effect != null &&
    (isGlobal || isLocalIntro(effect));
  return (node) => {
    state.target = motionTarget(node);
    if (isPlaying)
      untrack(() => {
        manager.in();
      });
  };
}
