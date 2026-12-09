import { flushSync } from "svelte";
import type { Host } from "./host.ts";
import { flush, nativeHost } from "./renderer.ts";

export type NativeDetail = Record<string, unknown>;
export type NativeListener = (type: string, detail: NativeDetail) => unknown;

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

export function hasNativeView(name: string): boolean {
  return connect()?.native?.(0, name, "has", "{}") === "true";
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
    handles.next += 1;
    this.handle = handles.next;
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
