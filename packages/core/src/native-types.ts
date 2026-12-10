import type { Component } from "svelte";
import type { Attachment } from "svelte/attachments";

export type NativeDetail = Record<string, unknown>;
export type NativeListener = (type: string, detail: NativeDetail) => unknown;

export type NativeProps = Record<string, unknown>;
export type NativeEvents = Record<string, unknown>;
export type NativeFunctions = Record<
  string,
  (...args: Array<never>) => unknown
>;

export type NativeHandlers<Events extends NativeEvents> = {
  [Type in keyof Events & string as `on${Type}`]?: (
    detail: Events[Type],
  ) => unknown;
};

export type NativeViewProps<
  Props extends NativeProps,
  Events extends NativeEvents,
> = Props & NativeHandlers<Events>;

export type NativeViewOptions<
  Props extends NativeProps,
  Events extends NativeEvents,
  Methods extends NativeFunctions,
> = { web: Component<NativeViewProps<Props, Events>, Methods> };

export type NativeViewRef<Methods extends NativeFunctions> = Methods;

export type NativeViewFactory<
  Props extends NativeProps,
  Events extends NativeEvents,
  Methods extends NativeFunctions,
> = {
  (
    props: () => NativeViewProps<Props, Events>,
    ref?: NativeViewRef<Methods>,
  ): Attachment<HTMLElement>;
  ref: () => NativeViewRef<Methods>;
};

export type NativeEmitter<Detail> = (detail: Detail) => void;

export type NativeWebModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = {
  functions?: Partial<Functions>;
  events?: {
    [Type in keyof Events]?: (emit: NativeEmitter<Events[Type]>) => () => void;
  };
};

export type NativeModuleOptions<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = { web?: NativeWebModule<Functions, Events> };

export type NativeModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = Functions & {
  on: <Type extends keyof Events & string>(
    type: Type,
    listener: (detail: Events[Type]) => void,
  ) => () => void;
};

export function changedProps(
  previous: NativeDetail,
  next: NativeDetail,
): NativeDetail | null {
  let changed: NativeDetail | null = null;
  for (const [key, value] of Object.entries(next)) {
    if (JSON.stringify(value) === JSON.stringify(previous[key])) continue;
    changed ??= {};
    changed[key] = value;
  }
  for (const key of Object.keys(previous)) {
    if (Object.hasOwn(next, key)) continue;
    changed ??= {};
    changed[key] = null;
  }
  return changed;
}

export function plainProps(props: NativeDetail): NativeDetail {
  const plain: NativeDetail = {};
  for (const [key, value] of Object.entries(props))
    if (typeof value !== "function" && value !== undefined) plain[key] = value;
  return plain;
}

export function handlerOf(
  props: NativeDetail,
  type: string,
): ((detail: unknown) => unknown) | null {
  const handler = props[`on${type}`];
  return typeof handler === "function"
    ? (handler as (detail: unknown) => unknown)
    : null;
}

type Invoke = (fn: string, args: Array<unknown>) => unknown;
type Slot = { invoke: Invoke | null };

const SLOT = Symbol("slot");

export function createRef<Methods extends NativeFunctions>(
  name: string,
): NativeViewRef<Methods> {
  const slot: Slot = { invoke: null };
  return new Proxy({} as NativeViewRef<Methods>, {
    get(_, key) {
      if (key === SLOT) return slot;
      if (typeof key !== "string" || key === "then") return;
      return (...args: Array<unknown>) => {
        if (slot.invoke == null)
          throw new Error(`the ${name} view isn't mounted`);
        return slot.invoke(key, args);
      };
    },
  });
}

export function bindRef(ref: object | undefined, invoke: Invoke | null): void {
  if (ref == null) return;
  const slot = Reflect.get(ref, SLOT) as Slot | undefined;
  if (slot != null) slot.invoke = invoke;
}

export type MenuEntry =
  | { kind: "section"; title?: string | undefined; children: Array<MenuEntry> }
  | {
      kind: "item" | "checkbox" | "radio";
      id: string;
      title: string;
      disabled?: boolean;
      destructive?: boolean;
      checked?: boolean;
      shortcut?: string;
      icon?: number;
    }
  | {
      kind: "submenu";
      id: string;
      title: string;
      disabled?: boolean;
      icon?: number;
      children: Array<MenuEntry>;
    };
