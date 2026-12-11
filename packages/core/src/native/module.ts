import { flushSync } from "svelte";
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

type Receiver = { module: ModuleState; slot: number };

type Shared = {
  writer: Writer;
  pending: Map<number, Pending>;
  receivers: Map<number, Receiver>;
  next: number;
};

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
      waiting.reject(new DOMException(message, String(value)));
      return;
    }
    try {
      waiting.resolve(waiting.settle == null ? value : waiting.settle(value));
    } catch (error) {
      waiting.reject(error);
    }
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
  ): Promise<unknown> {
    const state = this.state;
    state.next += 1;
    const call = state.next;
    return new Promise((resolve, reject) => {
      state.pending.set(call, { resolve, reject, settle });
      try {
        start(call);
      } catch (error) {
        state.pending.delete(call);
        reject(error);
      }
    });
  }

  signal(): number {
    return 0;
  }

  callback(): number {
    return 0;
  }
}

class ModuleState {
  private readonly listeners = new Map<
    string,
    Set<(detail: unknown) => unknown>
  >();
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
        return this.checked(slot, (...args: Array<never>) => {
          if (!slot.async) return headless.call(name, slot.name, args);
          try {
            return Promise.resolve(headless.call(name, slot.name, args));
          } catch (error) {
            return Promise.reject(error);
          }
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

  private observe(type: string, isActive: boolean): void {
    const host = this.host;
    if (host == null) return;
    const headless = this.headless(host);
    if (headless != null)
      headless.observe(this.descriptor.name, type, isActive);
    else host.nativeObserve?.(this.base + this.slotOf(type), isActive);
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
        const result = this.dispatch(event, detail);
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
        if (slot.k === "e") {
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
      if (set.size > 0) this.observe(type, true);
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
      if (this.host === nativeHost()) this.observe(type, true);
      else this.bound();
    }
    return () => {
      const current = this.listeners.get(type);
      if (current?.delete(listener) !== true || current.size > 0) return;
      if (this.host != null && this.host === nativeHost())
        this.observe(type, false);
    };
  }

  dispatch(type: string, detail: unknown): unknown {
    let result: unknown;
    const listeners = this.listeners.get(type) ?? [];
    for (const listener of listeners) result = listener(detail);
    return result;
  }

  receive(slot: number, data: ArrayBuffer | null): unknown {
    const event = this.descriptor.slots[slot];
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
    else if (slot.k === "g") {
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
