import { flushSync } from "svelte";
import type { Host } from "./host.ts";
import type {
  NativeDetail,
  NativeEvents,
  NativeFunctions,
  NativeListener,
  NativeModule,
  NativeModuleOptions,
} from "./native-types.ts";
import { flush, nativeHost } from "./renderer.ts";

export const VIEW_ATTRIBUTE = "data-sveltenative-view";
const SETTLE = "#settle";

const listeners = new Map<number, NativeListener>();
const views = new Map<number, NativeView>();
const connected = new WeakSet<Host>();
const handles = { next: 0 };

function settle(): void {
  flushSync();
  flush();
}

function connect(): Host | null {
  const host = nativeHost();
  if (host?.native == null) return null;
  if (!connected.has(host)) {
    connected.add(host);
    host.nativeEvent = (handle, type, detail) => {
      const listener = listeners.get(handle);
      if (listener == null) return "";
      const result = listener(
        type,
        detail === "" ? {} : (JSON.parse(detail) as NativeDetail),
      );
      settle();
      return result == null ? "" : JSON.stringify(result);
    };
  }
  return host;
}

function nextHandle(): number {
  handles.next += 1;
  return handles.next;
}

export function hasNativeView(name: string): boolean {
  return connect()?.native?.(0, name, "has", "{}") === "true";
}

export function hasNativeModule(name: string): boolean {
  return connect()?.native?.(0, name, "hasModule", "{}") === "true";
}

export function nativeViews(): Array<NativeView> {
  return [...views.values()];
}

export class NativeView {
  private isDestroyed = false;
  readonly handle: number;
  readonly name: string;
  props: NativeDetail;

  constructor(name: string, props: NativeDetail, listener: NativeListener) {
    this.handle = nextHandle();
    this.name = name;
    this.props = props;
    listeners.set(this.handle, listener);
    views.set(this.handle, this);
    this.call("create", props);
  }

  call(method: string, props: NativeDetail = {}): unknown {
    if (this.isDestroyed) return null;
    const result =
      connect()?.native?.(
        this.handle,
        this.name,
        method,
        JSON.stringify(props),
      ) ?? "";
    return result === "" ? null : (JSON.parse(result) as unknown);
  }

  update(props: NativeDetail): void {
    this.props = { ...this.props, ...props };
    this.call("update", props);
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.call("destroy");
    this.isDestroyed = true;
    listeners.delete(this.handle);
    views.delete(this.handle);
  }
}

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type Binding = { host: Host; handle: number };

type Reply = { value?: unknown; error?: string; pending?: boolean };

export function nativeModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents = Record<never, never>,
>(
  name: string,
  _options: NativeModuleOptions<Functions, Events> = {},
): NativeModule<Functions, Events> {
  const subscribers = new Map<string, Set<(detail: unknown) => void>>();
  const pending = new Map<number, Pending>();
  const calls = { next: 0 };
  let binding: Binding | null = null;

  function receive(type: string, detail: NativeDetail): unknown {
    if (type === SETTLE) {
      const id = Number(detail.id);
      const waiting = pending.get(id);
      pending.delete(id);
      if (typeof detail.error === "string")
        waiting?.reject(new Error(detail.error));
      else waiting?.resolve(detail.value ?? undefined);
      return null;
    }
    const each = subscribers.get(type) ?? [];
    for (const listener of each) listener(detail);
    return null;
  }

  function bound(): Binding {
    const host = connect();
    if (host?.native == null)
      throw new Error(`${name} needs a native host, and none is running`);
    if (binding?.host === host) return binding;
    if (binding != null) listeners.delete(binding.handle);
    const handle = nextHandle();
    listeners.set(handle, receive);
    if (host.native(handle, name, "module", "{}") !== "true") {
      listeners.delete(handle);
      throw new Error(
        `The app has no native module named ${name}. Register it on both platforms and rebuild the app.`,
      );
    }
    binding = { host, handle };
    for (const type of subscribers.keys())
      host.native(handle, name, "observe", JSON.stringify({ event: type }));
    return binding;
  }

  function send(method: string, detail: NativeDetail): string {
    const { host, handle } = bound();
    return host.native?.(handle, name, method, JSON.stringify(detail)) ?? "";
  }

  function call(fn: string, args: Array<unknown>): unknown {
    calls.next += 1;
    const id = calls.next;
    const raw = send("call", { fn, args, id });
    const reply = (raw === "" ? {} : JSON.parse(raw)) as Reply;
    if (reply.error != null) throw new Error(reply.error);
    if (reply.pending !== true) return reply.value ?? undefined;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  }

  function on(type: string, listener: (detail: unknown) => void): () => void {
    let set = subscribers.get(type);
    if (set == null) {
      set = new Set();
      subscribers.set(type, set);
    }
    const isFirst = set.size === 0;
    set.add(listener);
    if (isFirst) send("observe", { event: type });
    return () => {
      const current = subscribers.get(type);
      if (current?.delete(listener) !== true || current.size > 0) return;
      subscribers.delete(type);
      const host = nativeHost();
      if (host != null && binding?.host === host)
        send("unobserve", { event: type });
    };
  }

  const target = { on } as NativeModule<Functions, Events>;
  return new Proxy(target, {
    get(target, key) {
      if (key === "on") return target.on;
      if (typeof key !== "string" || key === "then") return;
      return (...args: Array<unknown>) => call(key, args);
    },
  });
}
