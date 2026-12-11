import { untrack } from "svelte";
import { nodeIdOf, VIEW_ATTRIBUTE } from "#native-bridge";
import { bindRef, createRef } from "#native-types";
import { flush, setNaturalSize } from "#renderer";
import type {
  Descriptor,
  NativeView,
  ViewAttachment,
  ViewComponentModule,
  ViewMethods,
  ViewOptions,
  ViewProps,
  ViewSpec,
} from "./types.ts";
import { ModuleState } from "./module.ts";
import { webView } from "./web-view.ts";

type Props = Record<string, unknown>;
type Size = { width: number; height: number };
type Instance = {
  update: (changed: number, props: Props) => Size;
  close: () => void;
  on: (type: string, listener: (detail: unknown) => unknown) => () => void;
};

function isSame(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left instanceof Date && right instanceof Date)
    return left.getTime() === right.getTime();
  if (
    typeof left !== "object" ||
    typeof right !== "object" ||
    left == null ||
    right == null ||
    Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)
  )
    return false;
  if (Array.isArray(left) && Array.isArray(right))
    return (
      left.length === right.length &&
      left.every((item, index) => isSame(item, right[index]))
    );
  if (Object.getPrototypeOf(left) !== Object.prototype) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => isSame(Reflect.get(left, key), Reflect.get(right, key)))
  );
}

export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
): NativeView<Spec>;
export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
  descriptor?: Descriptor,
  component?: ViewComponentModule<Spec>,
): NativeView<Spec> {
  if (component == null || descriptor?.view == null)
    throw new Error(
      `defineView("${name}") must be called in a *.native.ts file, which the Svelte Native Vite plugin compiles`,
    );
  const { view } = descriptor;
  let Native: (new (node: number, props: Props) => Instance) | null = null;
  const module = new ModuleState(
    {
      ...descriptor,
      define: (_, value) => {
        Native = value as new (node: number, props: Props) => Instance;
      },
    },
    {},
    options.web,
  );
  module.define(view.instance);
  const web = webView<Spec>(name, options.web);
  const pick = (props: object): Props => {
    const out: Props = {};
    for (const prop of view.props)
      out[prop.name] = Reflect.get(props, prop.name);
    return out;
  };
  const changes = (previous: Props, next: Props): number => {
    let mask = 0;
    for (const [index, prop] of view.props.entries())
      if (!isSame(previous[prop.name], next[prop.name])) mask |= 1 << index;
    return mask;
  };
  const show =
    (props: () => ViewProps<Spec>, ref?: ViewMethods<Spec>) =>
    (element: HTMLElement): (() => void) | undefined => {
      if (Native == null || !module.supported) {
        console.warn(
          `The app has no native view named ${name}. Add its Swift and Kotlin code and rebuild the app.`,
        );
        return;
      }
      if (module.isWeb) return web(props, ref)(element);
      const node = nodeIdOf(element) ?? 0;
      element.setAttribute(VIEW_ATTRIBUTE, name);
      flush();
      let current: object = untrack(props);
      let sent = pick(current);
      let size: Size = { width: -1, height: -1 };
      const resize = (next: Size): void => {
        if (next.width === size.width && next.height === size.height) return;
        size = next;
        setNaturalSize(node, next.width, next.height);
      };
      const instance = new Native(node, sent);
      const stops = view.events.map((event) =>
        instance.on(event, (detail) => {
          const handler: unknown = Reflect.get(
            current,
            `on${event.toLowerCase()}`,
          );
          return typeof handler === "function"
            ? (handler as (detail: unknown) => unknown)(detail)
            : undefined;
        }),
      );
      stops.push(instance.on("resize", (next) => resize(next as Size)));
      resize(instance.update(0, sent));
      bindRef(ref, (fn, args) =>
        Reflect.apply(
          Reflect.get(instance, fn) as (...args: Array<unknown>) => unknown,
          instance,
          args,
        ),
      );
      $effect(() => {
        const next = props();
        current = next;
        const plain = pick(next);
        const changed = changes(sent, plain);
        sent = plain;
        if (changed !== 0)
          untrack(() => resize(instance.update(changed, plain)));
      });
      return () => {
        bindRef(ref, null);
        for (const stop of stops) stop();
        instance.close();
        resize({ width: 0, height: 0 });
        element.removeAttribute(VIEW_ATTRIBUTE);
      };
    };
  const attach: ViewAttachment<Spec> = Object.assign(show, {
    ref: () => createRef<ViewMethods<Spec>>(name),
    supported: false,
  });
  Object.defineProperty(attach, "supported", { get: () => module.supported });
  component.connect$(attach);
  return { attach, Component: component.default };
}
