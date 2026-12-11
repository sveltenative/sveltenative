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
type MountedView<Spec extends ViewSpec> = {
  methods: ViewMethods<Spec>;
  update: (props: object) => void;
  close: () => void;
};
type Mount = (element: object, props: object) => MountedView<ViewSpec> | null;
type Instance = {
  update: (changed: number, props: Props) => Size;
  close: () => void;
  on: (type: string, listener: (detail: unknown) => unknown) => () => void;
};

const mounts = new WeakMap<object, Mount>();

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
  const mount = (element: object, props: object): MountedView<Spec> | null => {
    if (Native == null || !module.supported || module.isWeb) return null;
    const node = nodeIdOf(element) ?? 0;
    let current = props;
    let sent = pick(props);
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
    const methods: Record<string, unknown> = {};
    for (const method of view.methods)
      methods[method] = (...args: Array<unknown>): unknown =>
        Reflect.apply(
          Reflect.get(instance, method) as (...each: Array<unknown>) => unknown,
          instance,
          args,
        );
    return {
      methods,
      update: (next) => {
        current = next;
        const plain = pick(next);
        const changed = changes(sent, plain);
        sent = plain;
        if (changed !== 0) resize(instance.update(changed, plain));
      },
      close: () => {
        for (const stop of stops) stop();
        instance.close();
        resize({ width: 0, height: 0 });
      },
    };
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
      element.setAttribute(VIEW_ATTRIBUTE, name);
      flush();
      const mounted = mount(element, untrack(props));
      if (mounted == null) return;
      bindRef(ref, (fn, args) =>
        Reflect.apply(
          Reflect.get(mounted.methods, fn) as (
            ...each: Array<unknown>
          ) => unknown,
          mounted.methods,
          args,
        ),
      );
      $effect(() => {
        const next = props();
        pick(next);
        untrack(() => {
          mounted.update(next);
        });
      });
      return () => {
        bindRef(ref, null);
        mounted.close();
        element.removeAttribute(VIEW_ATTRIBUTE);
      };
    };
  const attach: ViewAttachment<Spec> = Object.assign(show, {
    ref: () => createRef<ViewMethods<Spec>>(name),
    supported: false,
  });
  Object.defineProperty(attach, "supported", { get: () => module.supported });
  component.connect$(attach);
  const defined = { attach, Component: component.default };
  mounts.set(defined, mount);
  return defined;
}

export function mountView<Spec extends ViewSpec>(
  view: NativeView<Spec>,
  element: object,
  props: NoInfer<ViewProps<Spec>>,
): MountedView<Spec> | null {
  return (mounts.get(view)?.(element, props) ??
    null) as MountedView<Spec> | null;
}
