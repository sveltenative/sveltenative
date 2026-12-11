import type { Attachment } from "svelte/attachments";
import { untrack } from "svelte";
import type {
  NativeDetail,
  NativeEvents,
  NativeFunctions,
  NativeProps,
  NativeViewFactory,
  NativeViewOptions,
  NativeViewProps,
  NativeViewRef,
} from "./native-types.ts";
import {
  CustomView,
  hasNativeView,
  nodeIdOf,
  VIEW_ATTRIBUTE,
} from "./native-bridge.ts";
import {
  bindRef,
  changedProps,
  createRef,
  handlerOf,
  plainProps,
} from "./native-types.ts";
import { flush } from "./renderer.ts";

export { hasNativeView } from "./native-bridge.ts";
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
export { defineModule } from "./native/module.ts";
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

export function nativeView<
  Props extends NativeProps,
  Events extends NativeEvents = Record<never, never>,
  Methods extends NativeFunctions = Record<never, never>,
>(
  name: string,
  _options: NativeViewOptions<Props, Events, Methods>,
): NativeViewFactory<Props, Events, Methods> {
  const attach =
    (
      props: () => NativeViewProps<Props, Events>,
      ref?: NativeViewRef<Methods>,
    ): Attachment<HTMLElement> =>
    (element) => {
      if (!hasNativeView(name)) {
        console.warn(
          `The app has no native view named ${name}. Register it on both platforms and rebuild the app.`,
        );
        return;
      }
      let current: NativeDetail = untrack(props);
      let sent = plainProps(current);
      const node = nodeIdOf(element) ?? 0;
      element.setAttribute(VIEW_ATTRIBUTE, name);
      flush();
      const view = new CustomView(
        name,
        node,
        sent,
        (type, detail) => handlerOf(current, type)?.(detail) ?? null,
      );
      bindRef(ref, (fn, args) => view.invoke(fn, args));
      $effect(() => {
        const next: NativeDetail = props();
        current = next;
        const plain = plainProps(next);
        const changed = changedProps(sent, plain);
        sent = plain;
        if (changed != null) untrack(() => view.update(changed));
      });
      return () => {
        bindRef(ref, null);
        view.destroy();
        element.removeAttribute(VIEW_ATTRIBUTE);
      };
    };
  return Object.assign(attach, { ref: () => createRef<Methods>(name) });
}
