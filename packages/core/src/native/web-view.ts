import type { Component } from "svelte";
import { mount, unmount } from "svelte";
import { bindRef } from "#native-types";
import type { ViewMethods, ViewProps, ViewSpec } from "./types.ts";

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

export function webView<Spec extends ViewSpec>(
  name: string,
  web: unknown,
): (
  props: () => ViewProps<Spec>,
  ref?: ViewMethods<Spec>,
) => (element: HTMLElement) => () => void {
  let loaded = componentOf(web);
  let loading: Promise<void> | null = null;
  const load = async (): Promise<void> => {
    if (typeof web === "function")
      loaded = componentOf(await (web as () => Promise<unknown>)());
  };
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
      if (loaded == null) void (loading ??= load()).then(start);
      else start();
      return () => {
        isDone = true;
        bindRef(ref, null);
        if (instance != null) void unmount(instance);
      };
    };
  return show;
}
