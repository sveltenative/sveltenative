---
title: @sveltenative/core/native
---

These declare the [custom native code](custom-native-code) that your components use.

<!-- generated: native -->

```ts
import {
  defineModule,
  defineView,
  NativeObject,
  openPermissionSettings,
  permissionDetails,
  requestPermission,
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

## defineView

Defines a native view from its spec, the interface you pass as `Spec`. Call it in a `.native.ts` file, which the Vite plugin compiles into a component and an attachment for the view. In the web build, both mount the `web` component instead.

<!-- generated: native-defineView -->

```ts
export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
): NativeView<Spec>;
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

## openPermissionSettings

Opens the app's page in the system settings, where the user can change a permission they refused. On the web, it rejects with a `NotSupportedError`.

<!-- generated: native-openPermissionSettings -->

```ts
export function openPermissionSettings(): Promise<void>;
```

<!-- end generated -->

## permissionDetails

Returns a permission's state together with what the platform tells beyond it: whether the app can still ask (`canAsk`), and whether the grant is limited, provisional, precise, or covers the background. On the web, only `state` and `canAsk` come from the browser.

<!-- generated: native-permissionDetails -->

```ts
export function permissionDetails(name: string): Promise<PermissionDetails>;
```

<!-- end generated -->

## requestPermission

Asks the user for a permission, without calling the API that needs it, and returns the new state. If the permission isn't `prompt`, it returns the state without asking.

<!-- generated: native-requestPermission -->

```ts
export function requestPermission(
  name: string,
  options?: Record<string, unknown>,
): Promise<PermissionState>;
```

<!-- end generated -->

## Types

### Bindable

Marks a view prop that works with `bind:`. The component writes the prop back from the detail of the `EventName` event (`change` by default).

<!-- generated: native-Bindable -->

```ts
export type Bindable<Value, EventName extends string = "change"> = Value & {
  readonly [BINDABLE]: EventName;
};
```

<!-- end generated -->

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

What you pass to `defineModule`, where `workers: true` makes the module available in Web Workers and `web` loads the module's web implementation.

<!-- generated: native-ModuleOptions -->

```ts
export type ModuleOptions<Spec> = {
  permissions?: Record<string, string>;
  workers?: boolean;
  web?: () => Promise<{ default: WebModule<Spec> }>;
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

### NativeView

`defineView` returns `Component`, which renders the view in a `<div>`. `attach` is the attachment that shows the view in an element you write yourself.

<!-- generated: native-NativeView -->

```ts
export type NativeView<Spec extends ViewSpec> = {
  attach: ViewAttachment<Spec>;
  Component: Component<
    ViewProps<Spec> &
      Omit<HTMLAttributes<HTMLDivElement>, keyof ViewProps<Spec>>,
    ViewMethods<Spec>,
    {
      [Key in keyof Spec["props"]]-?: NonNullable<
        Spec["props"][Key]
      > extends Bindable<unknown, string>
        ? Key & string
        : never;
    }[keyof Spec["props"]]
  >;
};
```

<!-- end generated -->

### Observed

Declares a property in a spec that the native side reports whenever its value changes, so that reading it in a template or in `$derived` stays current.

<!-- generated: native-Observed -->

```ts
export type Observed<Value> = Value & { readonly [OBSERVED]: Value };
```

<!-- end generated -->

### PermissionDetails

What `permissionDetails` returns.

<!-- generated: native-PermissionDetails -->

```ts
export type PermissionDetails = {
  state: PermissionState;
  canAsk: boolean;
  limited: boolean;
  provisional: boolean;
  precise: boolean;
  background: boolean;
};
```

<!-- end generated -->

### PermissionState

The state of a permission, as `PermissionStatus.state` reports it.

<!-- generated: native-PermissionState -->

```ts
export type PermissionState = "granted" | "denied" | "prompt";
```

<!-- end generated -->

### ViewAttachment

The attachment that `defineView` returns as `attach`. Its `ref()` creates a ref for calling the view's methods, and `supported` tells you whether the running app links the view.

<!-- generated: native-ViewAttachment -->

```ts
export type ViewAttachment<Spec extends ViewSpec> = ((
  props: () => ViewProps<Spec>,
  ref?: ViewMethods<Spec>,
) => Attachment<HTMLElement>) & {
  ref: () => ViewMethods<Spec>;
  readonly supported: boolean;
};
```

<!-- end generated -->

### ViewMethods

The methods of a view's spec, which the component exports and a ref has.

<!-- generated: native-ViewMethods -->

```ts
export type ViewMethods<Spec extends ViewSpec> = NonNullable<Spec["methods"]>;
```

<!-- end generated -->

### ViewOptions

What you pass to `defineView` (`web` loads the component that stands in for the view on the web).

<!-- generated: native-ViewOptions -->

```ts
export type ViewOptions<Spec extends ViewSpec> = {
  web: () => Promise<{
    default: Component<ViewProps<Spec>, ViewMethods<Spec>>;
  }>;
};
```

<!-- end generated -->

### ViewProps

The props and event handlers of a view, such as `onchange` for a `change` event, which the `web` component also accepts as props.

<!-- generated: native-ViewProps -->

```ts
export type ViewProps<Spec extends ViewSpec> = {
  [Key in keyof Spec["props"]]: Spec["props"][Key] extends infer Value
    ? Value extends Bindable<infer Inner, string>
      ? Inner
      : Value
    : never;
} & {
  [
    Key in keyof Spec["events"] as `on${Lowercase<Key & string>}`
  ]?: Spec["events"][Key] extends Event<infer Detail, infer Result>
    ? (detail: Detail) => Result
    : never;
};
```

<!-- end generated -->

### ViewSpec

A view's spec has three parts: `props`, `events`, and `methods`.

<!-- generated: native-ViewSpec -->

```ts
export type ViewSpec = { props: object; events?: object; methods?: object };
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
  permissionState?: (name: string) => Promise<PermissionState>;
  requestPermission?: (name: string) => Promise<PermissionState>;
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
