import type { Attachment } from "svelte/attachments";
import { mount, unmount } from "svelte";
import type {
  NativeDetail,
  NativeEvents,
  NativeFunctions,
  NativeListener,
  NativeModule,
  NativeModuleOptions,
  NativeProps,
  NativeViewFactory,
  NativeViewOptions,
  NativeViewProps,
  NativeViewRef,
} from "./native-types.ts";
import { bindRef, createRef } from "./native-types.ts";

export type * from "./native-types.ts";

export function hasNativeView(_name: string): boolean {
  return false;
}

export function hasNativeModule(_name: string): boolean {
  return false;
}

export function nativeViews(): Array<NativeView> {
  return [];
}

export class NativeView {
  readonly handle = 0;
  readonly created = null;
  readonly name: string;
  props: NativeDetail;

  constructor(name: string, props: NativeDetail, _listener: NativeListener) {
    this.name = name;
    this.props = props;
  }

  call(_method: string, _props: NativeDetail = {}): unknown {
    return null;
  }

  update(props: NativeDetail): unknown {
    this.props = { ...this.props, ...props };
    return null;
  }

  destroy(): void {}
}

function live<Props extends object>(props: () => Props): Props {
  return new Proxy({} as Props, {
    get: (_, key) => Reflect.get(props(), key),
    has: (_, key) => Reflect.has(props(), key),
    ownKeys: () => Reflect.ownKeys(props()),
    getOwnPropertyDescriptor: (_, key) => {
      const current = props();
      return Reflect.has(current, key)
        ? {
            enumerable: true,
            configurable: true,
            value: Reflect.get(current, key),
          }
        : undefined;
    },
  });
}

export function nativeView<
  Props extends NativeProps,
  Events extends NativeEvents = Record<never, never>,
  Methods extends NativeFunctions = Record<never, never>,
>(
  name: string,
  { web }: NativeViewOptions<Props, Events, Methods>,
): NativeViewFactory<Props, Events, Methods> {
  const attach =
    (
      props: () => NativeViewProps<Props, Events>,
      ref?: NativeViewRef<Methods>,
    ): Attachment<HTMLElement> =>
    (element) => {
      const instance = mount(web, {
        target: element,
        props: live<NativeViewProps<Props, Events>>(props),
      });
      bindRef(ref, (fn, args) => {
        const method: unknown = Reflect.get(instance, fn);
        if (typeof method !== "function")
          throw new TypeError(`${name}'s web component doesn't export ${fn}`);
        return Reflect.apply(method, instance, args) as unknown;
      });
      return () => {
        bindRef(ref, null);
        void unmount(instance);
      };
    };
  return Object.assign(attach, { ref: () => createRef<Methods>(name) });
}

export function nativeModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents = Record<never, never>,
>(
  name: string,
  { web = {} }: NativeModuleOptions<Functions, Events> = {},
): NativeModule<Functions, Events> {
  const subscribers = new Map<string, Set<(detail: unknown) => void>>();
  const stops = new Map<string, () => void>();

  function on(type: string, listener: (detail: unknown) => void): () => void {
    let set = subscribers.get(type);
    if (set == null) {
      set = new Set();
      subscribers.set(type, set);
    }
    set.add(listener);
    const start = (
      web.events as
        | Record<
            string,
            ((emit: (detail: unknown) => void) => () => void) | undefined
          >
        | undefined
    )?.[type];
    if (start != null && set.size === 1)
      stops.set(
        type,
        start((detail) => {
          const current = subscribers.get(type) ?? [];
          for (const each of current) each(detail);
        }),
      );
    return () => {
      const current = subscribers.get(type);
      if (current?.delete(listener) !== true || current.size > 0) return;
      subscribers.delete(type);
      stops.get(type)?.();
      stops.delete(type);
    };
  }

  const target = { on } as NativeModule<Functions, Events>;
  return new Proxy(target, {
    get(target, key) {
      if (key === "on") return target.on;
      if (typeof key !== "string" || key === "then") return;
      const fn: unknown = web.functions?.[key];
      if (typeof fn === "function") return fn;
      return () => {
        throw new Error(
          `${name}.${key} is not available on the web; pass a web implementation to nativeModule("${name}")`,
        );
      };
    },
  });
}
