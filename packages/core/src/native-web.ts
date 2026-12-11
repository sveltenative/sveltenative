import type { Attachment } from "svelte/attachments";
import { mount, unmount } from "svelte";
import type {
  NativeEvents,
  NativeFunctions,
  NativeProps,
  NativeViewFactory,
  NativeViewOptions,
  NativeViewProps,
  NativeViewRef,
} from "./native-types.ts";
import { bindRef, createRef } from "./native-types.ts";

export type {
  NativeEvents,
  NativeFunctions,
  NativeHandlers,
  NativeProps,
  NativeViewFactory,
  NativeViewOptions,
  NativeViewProps,
  NativeViewRef,
} from "./native-types.ts";
export { NativeObject } from "./native/object.ts";
export type {
  Event,
  Int,
  Latest,
  ModuleOptions,
  NativeModule,
  Observed,
  WebModule,
  WebValue,
} from "./native/types.ts";
export { defineModule } from "./native/web-module.ts";

export function hasNativeView(_name: string): boolean {
  return false;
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
