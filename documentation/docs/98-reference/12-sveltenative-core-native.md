---
title: @sveltenative/core/native
---

These declare the [custom native code](custom-native-code) that your components use.

<!-- generated: native -->

```ts
import {
  defineModule,
  hasNativeView,
  NativeObject,
  nativeView,
} from "@sveltenative/core/native";
```

<!-- end generated -->

## defineModule

Defines a native module from its spec, the interface you pass as `Spec`. Call it as the default export of a `.native.ts` file, which the Vite plugin compiles into calls to the native side. In the web build, the module uses its `web` implementation.

<!-- generated: native-defineModule -->

```ts
export function defineModule<Spec>(
  name: string,
  options: ModuleOptions<Spec>,
): NativeModule<Spec>;
```

<!-- end generated -->

## hasNativeView

Returns whether the running app registered a native view with this name. It always returns `false` in the web build.

<!-- generated: native-hasNativeView -->

```ts
export function hasNativeView(name: string): boolean;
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

## NativeObject

The base class of a `declare class` in a spec. Its `on` method listens to one object's events and returns a function that stops listening. On the web, `on` calls the object's `observe` method when you add the first listener for an event.

<!-- generated: native-NativeObject -->

```ts
export class NativeObject {
  on<Name extends keyof this & string>(
    type: Name,
    listener: this[Name] extends Event<infer Detail, infer Result>
      ? (detail: Detail) => Result
      : never,
  ): () => void;
}
```

<!-- end generated -->

## Types

### Event

Declares an event in a spec, with the type of its detail.

<!-- generated: native-Event -->

```ts
export type Event<Detail, Result = void> = {
  readonly [EVENT]: (detail: Detail) => Result;
};
```

<!-- end generated -->

### Int

A number that the native side receives as a 32-bit integer (`Int` in Swift and Kotlin).

<!-- generated: native-Int -->

```ts
export type Int = number;
```

<!-- end generated -->

### Latest

Wraps the item type of a stream that keeps only the newest value when the reader falls behind (as in `ReadableStream<Latest<T>>`).

<!-- generated: native-Latest -->

```ts
export type Latest<Item> = { readonly [LATEST]: Item };
```

<!-- end generated -->

### ModuleOptions

What you pass to `defineModule` (`web` loads the module's web implementation).

<!-- generated: native-ModuleOptions -->

```ts
export type ModuleOptions<Spec> = {
  web?: () => Promise<{ default: WebModule<Spec> }>;
};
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

The module that `defineModule` returns, with the spec's functions, `supported` to check whether the running app links the module, and `on` to listen for an event.

<!-- generated: native-NativeModule -->

```ts
export type NativeModule<Spec> = {
  [
    Key in keyof Spec as Spec[Key] extends Event<never, unknown> ? never : Key
  ]: Spec[Key] extends Observed<infer Value>
    ? Value
    : Spec[Key] extends (
          ...args: infer Args
        ) => ReadableStream<Latest<infer Item>>
      ? (...args: Args) => ReadableStream<Item>
      : Spec[Key];
} & {
  readonly supported: boolean;
  on: <Name extends keyof Spec & string>(
    type: Name,
    listener: Spec[Name] extends Event<infer Detail, infer Result>
      ? (detail: Detail) => Result
      : never,
  ) => () => void;
};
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

### Observed

Declares a property in a spec that the native side reports whenever its value changes, so that reading it in a template or in `$derived` stays current.

<!-- generated: native-Observed -->

```ts
export type Observed<Value> = Value & { readonly [OBSERVED]: Value };
```

<!-- end generated -->

### WebModule

The web implementation of a module, with the spec's functions. Its `observe` starts an event and returns a function that stops it.

<!-- generated: native-WebModule -->

```ts
export type WebModule<Spec> = {
  [
    Key in keyof Spec as Spec[Key] extends Event<never, unknown> ? never : Key
  ]: Spec[Key] extends Observed<infer Value>
    ? WebValue<Value>
    : Spec[Key] extends (
          ...args: infer Args
        ) => ReadableStream<Latest<infer Item>>
      ? (
          ...args: {
            [Index in keyof Args]: WebValue<Args[Index]>;
          }
        ) => ReadableStream<WebValue<Item>>
      : Spec[Key] extends (...args: infer Args) => infer Result
        ? (
            ...args: {
              [Index in keyof Args]: WebValue<Args[Index]>;
            }
          ) => WebValue<Result>
        : WebValue<Spec[Key]>;
} & {
  observe?: (
    ...args: {
      [Key in keyof Spec]: Spec[Key] extends Event<infer Detail, infer Result>
        ? [type: Key, emit: (detail: Detail) => Result]
        : Spec[Key] extends Observed<unknown>
          ? [type: Key, changed: () => void]
          : never;
    }[keyof Spec]
  ) => () => void;
};
```

<!-- end generated -->

### WebValue

The type that a web implementation receives or returns in place of a spec's type. Each native object in it becomes the shape of its web class, with its `Observed` properties as plain values and without its events, even inside arrays, records, and Promises.

<!-- generated: native-WebValue -->

```ts
export type WebValue<Value> = Value extends NativeObject
  ? {
      [
        Key in keyof Value as Key extends "on"
          ? never
          : Value[Key] extends Event<never, unknown>
            ? never
            : Key
      ]: Value[Key] extends Observed<infer Inner> ? Inner : Value[Key];
    }
  : Value extends
        | Date
        | URL
        | Blob
        | ArrayBuffer
        | ArrayBufferView
        | AbortSignal
        | ReadableStream<unknown>
    ? Value
    : Value extends Array<infer Item>
      ? Array<WebValue<Item>>
      : Value extends Promise<infer Item>
        ? Promise<WebValue<Item>>
        : Value extends (...args: never) => unknown
          ? Value
          : Value extends object
            ? {
                [Key in keyof Value]: WebValue<Value[Key]>;
              }
            : Value;
```

<!-- end generated -->
