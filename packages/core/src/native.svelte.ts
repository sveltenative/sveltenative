import { untrack } from "svelte";
import type {
  NativeDetail,
  NativeEvents,
  NativeProps,
  NativeViewFactory,
  NativeViewOptions,
} from "./native-types.ts";
import { hasNativeView, NativeView, VIEW_ATTRIBUTE } from "./native-bridge.ts";
import { changedProps, handlerOf, plainProps } from "./native-types.ts";
import { flush } from "./renderer.ts";

export {
  hasNativeModule,
  hasNativeView,
  nativeModule,
  NativeView,
  nativeViews,
  VIEW_ATTRIBUTE,
} from "./native-bridge.ts";
export type * from "./native-types.ts";

export function nativeView<
  Props extends NativeProps,
  Events extends NativeEvents = Record<never, never>,
>(
  name: string,
  _options: NativeViewOptions<Props, Events>,
): NativeViewFactory<Props, Events> {
  return (props) => (element) => {
    if (!hasNativeView(name)) {
      console.warn(
        `The app has no native view named ${name}. Register it on both platforms and rebuild the app.`,
      );
      return;
    }
    let current: NativeDetail = untrack(props);
    let sent = plainProps(current);
    const node: unknown = Reflect.get(element, "nodeId");
    element.setAttribute(VIEW_ATTRIBUTE, name);
    flush();
    const view = new NativeView(
      name,
      { node, props: sent },
      (type, detail) => handlerOf(current, type)?.(detail) ?? null,
    );
    $effect(() => {
      const next: NativeDetail = props();
      current = next;
      const plain = plainProps(next);
      const changed = changedProps(sent, plain);
      sent = plain;
      if (changed != null) untrack(() => view.update(changed));
    });
    return () => {
      view.destroy();
      element.removeAttribute(VIEW_ATTRIBUTE);
    };
  };
}
