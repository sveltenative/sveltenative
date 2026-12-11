import type { Component } from "svelte";
import { mount, unmount } from "svelte";
import type {
  Descriptor,
  NativeView,
  ViewAttachment,
  ViewComponentModule,
  ViewMethods,
  ViewOptions,
  ViewProps,
  ViewSpec,
} from "./native/types.ts";
import { bindRef, createRef } from "./native-types.ts";

export { NativeObject } from "./native/object.ts";
export type {
  Bindable,
  Event,
  Int,
  Latest,
  ModuleOptions,
  NativeModule,
  NativeView,
  Observed,
  ViewAttachment,
  ViewMethods,
  ViewOptions,
  ViewProps,
  ViewSpec,
  WebModule,
  WebValue,
} from "./native/types.ts";
export { defineModule } from "./native/web-module.ts";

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

function componentOf(loaded: unknown): Component | null {
  if (typeof loaded !== "object" || loaded == null) return null;
  const found: unknown = Reflect.get(loaded, "default");
  return typeof found === "function" ? (found as Component) : null;
}

export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
): NativeView<Spec>;
export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
  _descriptor?: Descriptor,
  component?: ViewComponentModule<Spec>,
): NativeView<Spec> {
  if (component == null)
    throw new Error(
      `defineView("${name}") must be called in a *.native.ts file, which the Svelte Native Vite plugin compiles`,
    );
  const web: unknown = options.web;
  let loaded = componentOf(web);
  const load = async (): Promise<void> => {
    if (typeof web === "function")
      loaded = componentOf(await (web as () => Promise<unknown>)());
  };
  const loading = loaded == null ? load() : null;
  const show =
    (props: () => ViewProps<Spec>, ref?: ViewMethods<Spec>) =>
    (element: HTMLElement): (() => void) => {
      let instance: Record<string, unknown> | null = null;
      let isDone = false;
      const start = (): void => {
        if (isDone || loaded == null) return;
        const mounted: Record<string, unknown> = mount(loaded, {
          target: element,
          props: live(props),
        });
        instance = mounted;
        bindRef(ref, (fn, args) => {
          const method: unknown = Reflect.get(mounted, fn);
          if (typeof method !== "function")
            throw new TypeError(`${name}'s web component doesn't export ${fn}`);
          return Reflect.apply(method, mounted, args) as unknown;
        });
      };
      if (loaded == null) void loading?.then(start);
      else start();
      return () => {
        isDone = true;
        bindRef(ref, null);
        if (instance != null) void unmount(instance);
      };
    };
  const attach: ViewAttachment<Spec> = Object.assign(show, {
    ref: () => createRef<ViewMethods<Spec>>(name),
    supported: true,
  });
  component.connect$(attach);
  return { attach, Component: component.default };
}
