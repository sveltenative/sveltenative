---
title: @sveltenative/core/native
---

These declare the [custom native code](custom-native-code) that your components use.

<!-- generated: native -->

```ts
import {
  hasNativeModule,
  hasNativeView,
  nativeModule,
  nativeView,
} from "@sveltenative/core/native";
```

<!-- end generated -->

## hasNativeModule

Returns whether the running app registered a native module with this name. It always returns `false` in the web build; use it to fall back when an optional module is missing.

<!-- generated: native-hasNativeModule -->

```ts
export function hasNativeModule(name: string): boolean;
```

<!-- end generated -->

## hasNativeView

Returns whether the running app registered a native view with this name. It always returns `false` in the web build.

<!-- generated: native-hasNativeView -->

```ts
export function hasNativeView(name: string): boolean;
```

<!-- end generated -->

## nativeModule

Declares a native module and returns an object whose functions call the native side, with `on` to listen for its events. In the web build, the object takes its functions and events from the `web` option.

<!-- generated: native-nativeModule -->

```ts
export function nativeModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents = Record<never, never>,
>(
  name: string,
  options?: NativeModuleOptions<Functions, Events>,
): NativeModule<Functions, Events>;
```

<!-- end generated -->

## nativeView

Declares a native view and returns an attachment that shows the view in the element you attach it to. Its `ref()` creates a ref for calling the view's methods. In the web build, the attachment mounts the `web` component in the element.

<!-- generated: native-nativeView -->

```ts
export function nativeView<
  Props extends NativeProps,
  Events extends NativeEvents = Record<never, never>,
  Methods extends NativeFunctions = Record<never, never>,
>(
  name: string,
  options: NativeViewOptions<Props, Events, Methods>,
): NativeViewFactory<Props, Events, Methods>;
```

<!-- end generated -->

## Types

### NativeEmitter

The function that a web module's event source calls to emit an event.

<!-- generated: native-NativeEmitter -->

```ts
export type NativeEmitter<Detail> = (detail: Detail) => void;
```

<!-- end generated -->

### NativeEvents

Maps each event name to the type of its detail.

<!-- generated: native-NativeEvents -->

```ts
export type NativeEvents = Record<string, unknown>;
```

<!-- end generated -->

### NativeFunctions

Maps each function name to its signature.

<!-- generated: native-NativeFunctions -->

```ts
export type NativeFunctions = Record<
  string,
  (...args: Array<never>) => unknown
>;
```

<!-- end generated -->

### NativeHandlers

The handler props that a view's events add, such as `onchange` for a `change` event.

<!-- generated: native-NativeHandlers -->

```ts
export type NativeHandlers<Events extends NativeEvents> = {
  [Type in keyof Events & string as `on${Type}`]?: (
    detail: Events[Type],
  ) => unknown;
};
```

<!-- end generated -->

### NativeModule

The object that `nativeModule` returns.

<!-- generated: native-NativeModule -->

```ts
export type NativeModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = Functions & {
  on: <Type extends keyof Events & string>(
    type: Type,
    listener: (detail: Events[Type]) => void,
  ) => () => void;
};
```

<!-- end generated -->

### NativeModuleOptions

What you pass to `nativeModule`.

<!-- generated: native-NativeModuleOptions -->

```ts
export type NativeModuleOptions<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = { web?: NativeWebModule<Functions, Events> };
```

<!-- end generated -->

### NativeProps

Maps each prop of a view to its type.

<!-- generated: native-NativeProps -->

```ts
export type NativeProps = Record<string, unknown>;
```

<!-- end generated -->

### NativeViewFactory

The attachment factory that `nativeView` returns.

<!-- generated: native-NativeViewFactory -->

```ts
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
```

<!-- end generated -->

### NativeViewOptions

What you pass to `nativeView`.

<!-- generated: native-NativeViewOptions -->

```ts
export type NativeViewOptions<
  Props extends NativeProps,
  Events extends NativeEvents,
  Methods extends NativeFunctions,
> = { web: Component<NativeViewProps<Props, Events>, Methods> };
```

<!-- end generated -->

### NativeViewProps

The props and event handlers of a view, which the `web` component also takes as props.

<!-- generated: native-NativeViewProps -->

```ts
export type NativeViewProps<
  Props extends NativeProps,
  Events extends NativeEvents,
> = Props & NativeHandlers<Events>;
```

<!-- end generated -->

### NativeViewRef

A ref to a mounted view, with its methods. Calling a method on an unmounted view throws an error.

<!-- generated: native-NativeViewRef -->

```ts
export type NativeViewRef<Methods extends NativeFunctions> = Methods;
```

<!-- end generated -->

### NativeWebModule

The web build's version of a module, whose `functions` stand in for the native functions. Each source in `events` receives a function that emits the event and returns a function that stops it.

<!-- generated: native-NativeWebModule -->

```ts
export type NativeWebModule<
  Functions extends NativeFunctions,
  Events extends NativeEvents,
> = {
  functions?: Partial<Functions>;
  events?: {
    [Type in keyof Events]?: (emit: NativeEmitter<Events[Type]>) => () => void;
  };
};
```

<!-- end generated -->
