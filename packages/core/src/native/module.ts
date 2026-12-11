import { flushSync } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import type { Host } from "#host";
import { flush, nativeHost } from "#renderer";
import type {
  Binding,
  Descriptor,
  HeadlessNatives,
  ModuleOptions,
  NativeModule,
  SlotDescriptor,
} from "./types.ts";
import { checkArguments } from "./validate.ts";
import { Reader, Writer } from "./wire.ts";

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  settle: ((value: unknown) => unknown) | null;
};

type Stream = {
  controller: ReadableStreamDefaultController;
  decode: ((value: unknown) => unknown) | null;
  pulled: (() => void) | null;
};

type Callback = {
  fn: (argument?: unknown) => unknown;
  decode: ((reader: Reader) => unknown) | null;
  encode: ((writer: Writer, value: unknown) => void) | null;
};

type Receiver = { module: ModuleState; slot: number };

type Shared = {
  writer: Writer;
  pending: Map<number, Pending>;
  streams: Map<number, Stream>;
  callbacks: Map<number, Callback>;
  receivers: Map<number, Receiver>;
  next: number;
};

const CANCEL = 0;
const PULL = 1;

function failure(name: unknown, message: string): DOMException {
  return new DOMException(message, String(name));
}

function abortSignal(signal: unknown): AbortSignal | null {
  return signal instanceof AbortSignal ? signal : null;
}

const shared = new WeakMap<Host, Shared>();

function settle(): void {
  flushSync();
  flush();
}

function sharedOf(host: Host): Shared {
  const existing = shared.get(host);
  if (existing != null) return existing;
  const grow = (size: number): ArrayBuffer =>
    host.nativeScratch?.(size) ?? new ArrayBuffer(size);
  const state: Shared = {
    writer: new Writer(grow(256), grow),
    pending: new Map(),
    streams: new Map(),
    callbacks: new Map(),
    receivers: new Map(),
    next: 0,
  };
  shared.set(host, state);
  host.nativeError = (name, message) => new DOMException(message, name);
  host.nativeSettle = (call, isOk, value, message = "") => {
    const waiting = state.pending.get(call);
    if (waiting == null) return;
    state.pending.delete(call);
    if (!isOk) {
      waiting.reject(failure(value, message));
      return;
    }
    try {
      waiting.resolve(waiting.settle == null ? value : waiting.settle(value));
    } catch (error) {
      waiting.reject(error);
    }
  };
  host.nativeStream = (id, kind, value, message = "") => {
    const stream = state.streams.get(id);
    if (stream == null) return;
    try {
      if (kind === 0)
        stream.controller.enqueue(
          stream.decode == null ? value : stream.decode(value),
        );
      else {
        state.streams.delete(id);
        if (kind === 1) stream.controller.close();
        else stream.controller.error(failure(value, message));
      }
    } catch (error) {
      state.streams.delete(id);
      host.nativeControl?.(id, CANCEL);
      stream.controller.error(error);
    }
    stream.pulled?.();
    stream.pulled = null;
  };
  host.nativeInvoke = (id, data) => {
    const writer = state.writer.reset();
    try {
      const callback = state.callbacks.get(id);
      if (callback == null)
        throw new DOMException(
          "the callback was released",
          "InvalidStateError",
        );
      const result =
        callback.decode == null
          ? callback.fn()
          : callback.fn(
              data == null ? undefined : callback.decode(new Reader(data)),
            );
      writer.u8(0);
      callback.encode?.(writer, result);
    } catch (error) {
      writer.reset();
      writer.u8(1);
      writer.str(error instanceof Error ? error.name : "Error");
      writer.str(error instanceof Error ? error.message : String(error));
    }
    settle();
    return writer.offset;
  };
  host.nativeRelease = (id) => {
    state.callbacks.delete(id);
  };
  host.nativeEmit = (id, data) => {
    const receiver = state.receivers.get(id);
    if (receiver == null) return;
    const result = receiver.module.receive(receiver.slot, data);
    settle();
    return result;
  };
  return state;
}

async function abortable(
  start: () => Promise<unknown>,
  signal: AbortSignal | null,
): Promise<unknown> {
  if (signal == null) return start();
  signal.throwIfAborted();
  const { promise, reject } = Promise.withResolvers<never>();
  const onAbort = (): void => reject(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([start(), promise]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function streamOf(value: unknown): unknown {
  const iterate = (value as Partial<AsyncIterable<unknown>> | null)?.[
    Symbol.asyncIterator
  ];
  if (iterate == null || value instanceof ReadableStream) return value;
  const iterator = iterate.call(value);
  return new ReadableStream(
    {
      pull: async (controller) => {
        const next = await iterator.next();
        if (next.done === true) controller.close();
        else controller.enqueue(next.value);
      },
      cancel: async () => {
        await iterator.return?.();
      },
    },
    { highWaterMark: 0 },
  );
}

function notSupported(message: string): DOMException {
  return new DOMException(message, "NotSupportedError");
}

type CallingHost = Host & {
  nativeCall: (id: number, ...args: Array<unknown>) => unknown;
};

class NativeBinding implements Binding {
  private readonly state: Shared;
  readonly h: CallingHost;

  constructor(host: CallingHost) {
    this.h = host;
    this.state = sharedOf(host);
  }

  w(): Writer {
    return this.state.writer.reset();
  }

  index(values: Array<string>, value: unknown): number {
    return this.state.writer.index(values, String(value));
  }

  read(result: unknown, decode: (reader: Reader) => unknown): unknown {
    if (typeof result === "number")
      return decode(new Reader(this.state.writer.buffer, result));
    return this.decode(result, decode);
  }

  decode(value: unknown, decode: (reader: Reader) => unknown): unknown {
    if (!(value instanceof ArrayBuffer))
      throw new DOMException("native code sent no data", "DataError");
    return decode(new Reader(value));
  }

  async async(
    start: (call: number) => void,
    settle: ((value: unknown) => unknown) | null,
    signal?: unknown,
  ): Promise<unknown> {
    const { state, h } = this;
    const abort = abortSignal(signal);
    if (abort?.aborted === true) throw abort.reason;
    state.next += 1;
    const call = state.next;
    return new Promise((resolve, reject) => {
      const onAbort = (): void => {
        if (!state.pending.delete(call)) return;
        h.nativeControl?.(call, CANCEL);
        reject(abort?.reason);
      };
      const done = (): void => abort?.removeEventListener("abort", onAbort);
      state.pending.set(call, {
        resolve: (value) => {
          done();
          resolve(value);
        },
        reject: (error) => {
          done();
          reject(error);
        },
        settle,
      });
      abort?.addEventListener("abort", onAbort);
      try {
        start(call);
      } catch (error) {
        state.pending.delete(call);
        done();
        reject(error);
      }
    });
  }

  stream(
    start: (stream: number) => void,
    decode: ((value: unknown) => unknown) | null,
    signal?: unknown,
  ): ReadableStream {
    const { state, h } = this;
    const abort = abortSignal(signal);
    if (abort?.aborted === true) throw abort.reason;
    state.next += 1;
    const id = state.next;
    const cancel = (): void => {
      if (state.streams.delete(id)) h.nativeControl?.(id, CANCEL);
    };
    return new ReadableStream(
      {
        start: (controller) => {
          state.streams.set(id, { controller, decode, pulled: null });
          try {
            start(id);
          } catch (error) {
            state.streams.delete(id);
            throw error;
          }
          abort?.addEventListener("abort", () => {
            if (!state.streams.has(id)) return;
            cancel();
            controller.error(abort.reason);
          });
        },
        pull: async () =>
          new Promise<void>((resolve) => {
            const stream = state.streams.get(id);
            if (stream == null) {
              resolve();
              return;
            }
            stream.pulled = resolve;
            h.nativeControl?.(id, PULL);
          }),
        cancel,
      },
      { highWaterMark: 0 },
    );
  }

  callback(
    fn: unknown,
    decode: ((reader: Reader) => unknown) | null,
    encode: ((writer: Writer, value: unknown) => void) | null,
  ): number {
    if (typeof fn !== "function")
      throw new TypeError("the callback must be a function");
    this.state.next += 1;
    this.state.callbacks.set(this.state.next, {
      fn: fn as Callback["fn"],
      decode,
      encode,
    });
    return this.state.next;
  }
}

class ModuleState {
  private readonly listeners = new Map<
    string,
    Set<(detail: unknown) => unknown>
  >();
  private readonly cache = new Map<number, unknown>();
  private readonly watchers = new Map<number, () => void>();
  private host: Host | null = null;
  private base = 0;
  private members: Array<((...args: Array<never>) => unknown) | null> = [];
  private readonly target: object;
  readonly descriptor: Descriptor;

  constructor(descriptor: Descriptor, target: object) {
    this.descriptor = descriptor;
    this.target = target;
  }

  private headless(host: Host): HeadlessNatives | null {
    return host.nativeCall == null ? (host.natives ?? null) : null;
  }

  private checked(
    slot: SlotDescriptor,
    fn: (...args: Array<never>) => unknown,
  ): (...args: Array<never>) => unknown {
    if (!this.descriptor.isDev || slot.k !== "f" || slot.params.length === 0)
      return fn;
    const { descriptor } = this;
    return (...args: Array<never>) => {
      checkArguments(descriptor, slot.name, slot.params, args);
      return fn(...args);
    };
  }

  private fake(
    headless: HeadlessNatives,
    slot: SlotDescriptor,
  ): ((...args: Array<never>) => unknown) | null {
    const { name } = this.descriptor;
    switch (slot.k) {
      case "f": {
        const signalAt = slot.params.findIndex(
          (param) =>
            (param.type.kind === "optional" ? param.type.inner : param.type)
              .kind === "signal",
        );
        return this.checked(slot, (...args: Array<never>) => {
          if (slot.returns.kind === "stream")
            return streamOf(headless.call(name, slot.name, args));
          if (!slot.async) return headless.call(name, slot.name, args);
          return abortable(
            async () => headless.call(name, slot.name, args),
            abortSignal(args[signalAt]),
          );
        });
      }
      case "g": {
        return () => headless.get(name, slot.name);
      }
      case "s": {
        return (value: never) => headless.set(name, slot.name, value);
      }
      default: {
        return null;
      }
    }
  }

  private slotOf(type: string): number {
    const index = this.descriptor.slots.findIndex(
      (slot) => slot.k === "e" && slot.name === type,
    );
    if (index === -1)
      throw new TypeError(`${this.descriptor.name} has no event named ${type}`);
    return index;
  }

  private observe(slot: number, isActive: boolean): void {
    const host = this.host;
    if (host == null || host !== nativeHost()) return;
    const headless = this.headless(host);
    const name = this.descriptor.slots[slot]?.name ?? "";
    if (headless != null)
      headless.observe(this.descriptor.name, name, isActive);
    else host.nativeObserve?.(this.base + slot, isActive);
  }

  private changed(getter: number): void {
    this.cache.delete(getter);
    this.watchers.get(getter)?.();
  }

  private emitted(type: string, detail: unknown): unknown {
    const getter = this.descriptor.slots.findIndex(
      (slot) => slot.k === "g" && slot.observed && slot.name === type,
    );
    if (getter === -1) return this.dispatch(type, detail);
    this.changed(getter);
    return undefined;
  }

  bound(): this {
    const host: Host | null = nativeHost();
    if (host == null)
      throw notSupported(
        `${this.descriptor.name} needs a native host, and none is running`,
      );
    if (this.host === host) return this;
    const headless = this.headless(host);
    if (headless != null) {
      headless.bind(this.descriptor.name, this.descriptor, (event, detail) => {
        const result = this.emitted(event, detail);
        settle();
        return result;
      });
      this.members = this.descriptor.slots.map((slot) =>
        this.fake(headless, slot),
      );
    } else {
      if (host.nativeCall == null || host.nativeModule == null)
        throw notSupported(
          `this host can't run the ${this.descriptor.name} module`,
        );
      const binding = new NativeBinding(host as CallingHost);
      const base = host.nativeModule(
        this.descriptor.name,
        this.descriptor.hash,
      );
      const state = sharedOf(host);
      this.members = this.descriptor.slots.map((slot, index) => {
        if (slot.k === "e" || slot.k === "o") {
          state.receivers.set(base + index, { module: this, slot: index });
          return null;
        }
        return this.checked(slot, slot.make(binding, base + index));
      });
      this.base = base;
      for (const [index, slot] of this.descriptor.slots.entries())
        if (slot.k === "f")
          Object.defineProperty(this.target, slot.name, {
            value: this.members[index],
            enumerable: true,
          });
    }
    this.host = host;
    for (const [type, set] of this.listeners)
      if (set.size > 0) this.observe(this.slotOf(type), true);
    for (const getter of this.watchers.keys()) this.observe(getter + 1, true);
    return this;
  }

  member(index: number): (...args: Array<never>) => unknown {
    const found = this.bound().members[index];
    if (found == null)
      throw new TypeError(`${this.descriptor.name} has no member ${index}`);
    return found;
  }

  on(type: string, listener: (detail: unknown) => unknown): () => void {
    this.slotOf(type);
    let set = this.listeners.get(type);
    if (set == null) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
    if (set.size === 1) {
      if (this.host === nativeHost()) this.observe(this.slotOf(type), true);
      else this.bound();
    }
    return () => {
      const current = this.listeners.get(type);
      if (current?.delete(listener) !== true || current.size > 0) return;
      this.observe(this.slotOf(type), false);
    };
  }

  watch(getter: number, update: () => void): () => void {
    this.watchers.set(getter, update);
    if (this.host === nativeHost()) this.observe(getter + 1, true);
    else this.bound();
    return () => {
      this.watchers.delete(getter);
      this.cache.delete(getter);
      this.observe(getter + 1, false);
    };
  }

  observed(getter: number): unknown {
    if (this.cache.has(getter)) return this.cache.get(getter);
    const value = this.member(getter)();
    if (this.watchers.has(getter)) this.cache.set(getter, value);
    return value;
  }

  dispatch(type: string, detail: unknown): unknown {
    let result: unknown;
    const listeners = this.listeners.get(type) ?? [];
    for (const listener of listeners) result = listener(detail);
    return result;
  }

  receive(slot: number, data: ArrayBuffer | null): unknown {
    const event = this.descriptor.slots[slot];
    if (event?.k === "o") {
      this.changed(slot - 1);
      return undefined;
    }
    if (event?.k !== "e") return undefined;
    const detail = data == null ? undefined : event.decode(new Reader(data));
    const result = this.dispatch(event.name, detail);
    if (event.answer == null || this.host == null) return undefined;
    const writer = sharedOf(this.host).writer.reset();
    event.answer(writer, result);
    return writer.offset;
  }

  get supported(): boolean {
    try {
      this.bound();
      return true;
    } catch {
      return false;
    }
  }
}

export function defineModule<Spec>(
  name: string,
  options: ModuleOptions<Spec>,
): NativeModule<Spec>;
export function defineModule<Spec>(
  name: string,
  _options: ModuleOptions<Spec>,
  descriptor?: Descriptor,
): NativeModule<Spec> {
  if (descriptor == null)
    throw new Error(
      `defineModule("${name}") must be the default export of a *.native.ts file, which the Svelte Native Vite plugin compiles`,
    );
  const target: Record<string, unknown> = {};
  const state = new ModuleState(descriptor, target);
  Object.defineProperties(target, {
    supported: { get: () => state.supported, enumerable: true },
    on: {
      value: (type: string, listener: (detail: unknown) => unknown) =>
        state.on(type, listener),
    },
  });
  for (const [index, slot] of descriptor.slots.entries()) {
    if (slot.k === "f")
      Object.defineProperty(target, slot.name, {
        get: () => state.member(index),
        enumerable: true,
        configurable: true,
      });
    else if (slot.k === "g" && slot.observed) {
      const subscribe = createSubscriber((update) =>
        state.watch(index, update),
      );
      Object.defineProperty(target, slot.name, {
        get: () => {
          subscribe();
          return state.observed(index);
        },
        enumerable: true,
      });
    } else if (slot.k === "g") {
      const setter = descriptor.slots[index + 1];
      const hasSetter = setter?.k === "s" && setter.name === slot.name;
      Object.defineProperty(target, slot.name, {
        get: () => state.member(index)(),
        ...(hasSetter && {
          set: (value: never) => {
            state.member(index + 1)(value);
          },
        }),
        enumerable: true,
      });
    }
  }
  return target as NativeModule<Spec>;
}
