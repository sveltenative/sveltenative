---
title: Custom native code
---

When HTML and `@sveltenative/ui` don't cover what you need, you can write the native part yourself. A _native module_ is a set of functions and events (haptics, a share sheet, or a vendor SDK) that your components call from JavaScript. A _native view_ is a UIKit, SwiftUI, Android View, or Compose view that sits in your layout like an element.

## Native modules

You write a module as a TypeScript interface (the module's spec) in a file whose name ends in `.native.ts`. From that spec, the CLI generates the Swift protocol and the Kotlin class your native code implements. The Vite plugin generates the JavaScript that calls them:

```ts
/// file: src/device.native.ts
import { defineModule, type Event, type Int } from "@sveltenative/core/native";

export type ImpactStyle = "light" | "medium" | "heavy";

/** The device's haptics and battery. */
export interface Device {
  /** Plays one haptic impact. */
  haptic(style: ImpactStyle): void;
  /** The battery level, from 0 to 1. */
  battery(): Promise<number>;
  /** Fires once a second while something listens. */
  tick: Event<{ count: Int }>;
}

export default defineModule<Device>("Device", {
  web: () => import("./device.web.ts"),
});
```

The default export is the module. A method that returns a Promise is asynchronous; any other method returns its value synchronously. `Event<Detail>` declares an event, and doc comments carry over into the generated Swift and Kotlin.

```svelte
<script lang="ts">
  import Device from "./device.native.ts";

  let battery = $state<number | null>(null);
  let ticks = $state(0);

  $effect(() => {
    return Device.on("tick", (detail) => {
      ticks = detail.count;
    });
  });
</script>

<button onclick={() => Device.haptic("medium")}>Tap</button>
<button onclick={async () => (battery = await Device.battery())}>Battery</button
>
```

Because `Device.on` returns a cleanup function, it fits in `$effect`. The native side starts producing an event when the first listener arrives and stops when the last one leaves. A sensor or a timer runs only while something listens.

### Types

A spec can use these types:

| TypeScript                                          | Swift                                               | Kotlin                                                               |
| --------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------- |
| `number`                                            | `Double`                                            | `Double`                                                             |
| `Int`                                               | `Int`                                               | `Int`                                                                |
| `bigint`                                            | `Int64`                                             | `Long`                                                               |
| `boolean`                                           | `Bool`                                              | `Boolean`                                                            |
| `string`                                            | `String`                                            | `String`                                                             |
| a union of string literals                          | `enum`                                              | `enum class`                                                         |
| an interface or an object type                      | `struct`                                            | `data class`                                                         |
| a union of object types that share a literal field  | `enum` with associated values                       | `sealed interface`                                                   |
| `Array<T>`                                          | `[T]`                                               | `List<T>`                                                            |
| `Record<string, T>`                                 | `[String: T]`                                       | `Map<String, T>`                                                     |
| `T \| null`, `T \| undefined`, or an optional field | `T?`                                                | `T?`                                                                 |
| `ArrayBuffer` or a typed array                      | `RawSpan` in a synchronous method, otherwise `Data` | `java.nio.ByteBuffer` in a synchronous method, otherwise `ByteArray` |
| `Blob` or `File`                                    | `BlobRef`                                           | `BlobRef`                                                            |
| `unknown`                                           | `JSONValue`                                         | `JSONValue`                                                          |
| `Date`                                              | `Date`                                              | `java.util.Date`                                                     |
| `URL`                                               | `URL`                                               | `java.net.URI`                                                       |
| `AbortSignal` (a parameter)                         | task cancellation                                   | coroutine cancellation                                               |
| a function type (a parameter)                       | `JSFunction<A, R>`                                  | `JSFunction<A, R>`                                                   |
| `ReadableStream<T>` (a result)                      | `AsyncThrowingStream<T, Error>`                     | `Flow<T>`                                                            |
| a `declare class`                                   | the class                                           | the class's `Spec` class                                             |

Inline object types take their names from their owner, which is why the detail of the `tick` event above is `DeviceTickDetail`. Any other type (such as `any`, a tuple, or a generic) fails the build with an error that points to its line. In development, each call checks its arguments against the spec and throws a `TypeError` that names the argument that doesn't match.

A synchronous method gets its buffer arguments without a copy: a `RawSpan` in Swift and a direct `ByteBuffer` in Kotlin, which point at the JavaScript memory. Since that memory is valid only until the method returns, copy the bytes if you need them later. An asynchronous method gets a copy instead. A `BlobRef` holds a blob's type and bytes, and for a `File`, its name and modification time.

An `AbortSignal`, a function, or a `ReadableStream` can appear only directly in a method's parameters or result. Anywhere else, the build fails. A native object can appear anywhere in a spec, including inside records, arrays, maps, and events, except in the parameters or result of a function that a method takes.

A native error reaches JavaScript as a `DOMException`. To choose its name, throw `DOMError.notAllowed("...")` in Swift or `DOMException.notAllowed("...")` in Kotlin. Any other error becomes an `OperationError`, except a canceled task, which becomes an `AbortError`.

### Writing the native side

On iOS, your module implements the generated protocol, named after the module with `Spec` added at the end:

```swift
/// file: ios/DeviceModule.swift
import SvelteNative
import UIKit

final class DeviceModule: DeviceSpec {
  private var timer: Timer?
  private var count = 0

  func haptic(style: ImpactStyle) {
    UIImpactFeedbackGenerator(style: style == .heavy ? .heavy : .light).impactOccurred()
  }

  @MainActor func battery() async -> Double {
    UIDevice.current.isBatteryMonitoringEnabled = true
    return Double(UIDevice.current.batteryLevel)
  }

  func observe(_ member: DeviceObservable, active: Bool) {
    timer?.invalidate()
    guard active else { return }
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self else { return }
        self.count += 1
        self.emitTick(DeviceTickDetail(count: self.count))
      }
    }
  }
}
```

On Android, it extends the generated class:

```kotlin
/// file: android/com/example/DeviceModule.kt
package com.example

import dev.sveltenative.specs.DeviceObservable
import dev.sveltenative.specs.DeviceSpec
import dev.sveltenative.specs.ImpactStyle

class DeviceModule : DeviceSpec() {
  override fun haptic(style: ImpactStyle) = vibrate(style)

  override suspend fun battery(): Double = readBattery()

  override fun observe(member: DeviceObservable, active: Boolean) {
    if (active) startTicking() else stopTicking()
  }

  // ...
}
```

Because the Swift and Kotlin compilers check the native code against the spec, a renamed function or a changed type fails the build instead of failing at runtime. On Android, a module's `context` and `activity` give you what Android APIs usually need.

### Threads

JavaScript, synchronous functions, and the `emit` functions all run on the main thread, so a native call never makes JavaScript wait on a round trip. Keep synchronous functions quick, since a slow one holds up the frame.

Asynchronous functions run off the main thread, which keeps slow work in them from blocking JavaScript. In Swift, the protocol marks them `@concurrent`, which puts them on the global executor. In Kotlin, they run on `Dispatchers.Default`. When one needs the main thread (for UIKit or a View, for example), mark it `@MainActor` in Swift, as `battery` does above, or wrap its body in `withContext(Dispatchers.Main)` in Kotlin. The Promise settles back on the main thread either way.

### Observed values

A property typed `Observed<T>` is a current value that changes, such as a battery level or a network type:

```ts
export interface Device {
  /** How many haptic impacts have played. */
  readonly taps: Observed<Int>;
}
```

Reading `Device.taps` in a template or in `$derived` subscribes to it. While something reads it, the native side observes it and caches its value. When the native code calls the generated `tapsDidChange()` after a change, the next read fetches the new value. The generated `observe` function is called with `.taps` when the first reader arrives and when the last one leaves, the same as for events.

### Streams

A method that returns `ReadableStream<T>` produces values until the reader stops. Its return type is an `AsyncThrowingStream` in Swift and a `Flow` in Kotlin:

```ts
export interface Device {
  /** Counts up every `interval` milliseconds until the reader cancels. */
  count(interval: number): ReadableStream<Int>;
}
```

```swift
func count(interval: Double) -> AsyncThrowingStream<Int, Error> {
  AsyncThrowingStream { continuation in
    let task = Task {
      var value = 0
      while !Task.isCancelled {
        try? await Task.sleep(for: .milliseconds(interval))
        value += 1
        continuation.yield(value)
      }
    }
    continuation.onTermination = { _ in task.cancel() }
  }
}
```

```kotlin
override fun count(interval: Double): Flow<Int> = flow {
  var value = 0
  while (true) {
    delay(interval.toLong())
    emit(++value)
  }
}
```

JavaScript reads it with `getReader()` or `for await` and pulls one value at a time. A Kotlin flow suspends until the reader asks for the next value. A Swift stream buffers what it yields. When the reader cancels, the Swift stream terminates and the Kotlin flow's coroutine is canceled, which stops the producer. For a sensor that produces faster than JavaScript reads, `ReadableStream<Latest<T>>` keeps only the newest value.

### Cancellation

An asynchronous method or a stream can take an `AbortSignal`:

```ts
export interface Device {
  wait(ms: number, signal?: AbortSignal): Promise<void>;
}
```

The signal doesn't appear in Swift or Kotlin. When it aborts, the Promise rejects at once with the signal's reason, as `fetch` does, and the native task or coroutine is canceled. A Swift `Task.sleep`, a Kotlin `delay`, and other cancelable calls then stop the work.

### Callbacks

A parameter with a function type passes a JavaScript function that native code can call later:

```ts
export interface Device {
  steps(total: Int, step: (index: Int) => Int): Promise<Int>;
}
```

Native code receives a `JSFunction`. It can call one from any thread with `try await step(1)` in Swift or `step(1)` in a Kotlin coroutine, which runs the function on the main thread. On the main thread, `callSync` calls it and returns at once. Pass a record when a function needs more than one value, since a function takes at most one argument. The JavaScript function stays alive until the native code releases its `JSFunction`.

### Native objects

A spec can declare a class with `declare class`. JavaScript then gets a real class backed by a native object, which suits a resource that outlives one call, such as a recorder or an open file:

```ts
/// file: src/device.native.ts
import type { Event, Observed } from "@sveltenative/core/native";
import { defineModule, NativeObject } from "@sveltenative/core/native";

export declare class Recorder extends NativeObject {
  readonly level: Observed<number>;
  clipped: Event<number>;
  constructor(name: string);
  stop(): Promise<File>;
  close(): void;
}
```

Because the spec file exports the class, app code imports it next to the module and creates objects with `new`. Create one in `$effect` and close it in the cleanup:

```svelte
<script lang="ts">
  import { Recorder } from "./device.native.ts";

  $effect(() => {
    const recorder = new Recorder("memo");
    const stop = recorder.on("clipped", (db) => console.log(db));
    return () => {
      stop();
      recorder.close();
    };
  });
</script>
```

A class follows the same rules as a module for its methods, properties, `Observed` values, and events, and `on` listens to the events of one object. Extending `NativeObject` gives the class its typed `on`. Objects also work in a module's methods, as in `Device.same(recorder)`, and inside the records and arrays they take and return, as in `Device.tracks(): Array<Recorder>`. When native code passes back an object that JavaScript already holds, JavaScript gets that same object, so that `===` works.

A spec can use a class declared in another spec by importing its type, as in `import type { Recorder } from "./device.native.ts"`. The importing spec's own methods can then take and return `Recorder` objects. The Swift and Kotlin code of both modules sees the same native instances. If the spec that declares the class changes, the build regenerates every spec that imports it.

`close()` releases the native object at once, after which calling the object throws an `InvalidStateError`. The garbage collector releases an object that nobody closed. In development, when a class declares `close()`, the first object of that class that the garbage collector releases logs where it was created.

On iOS, a class with the same name implements the generated protocol and extends `NativeObject`. Swift frees it in `deinit` once neither JavaScript nor native code holds it. Override `nativeSize` with an estimate of the memory an object holds, so that the garbage collector frees large objects sooner:

```swift
/// file: ios/Recorder.swift
import SvelteNative

final class Recorder: NativeObject, RecorderSpec {
  init(name: String) {
    super.init()
  }

  var level: Double { 0 }

  override var nativeSize: Int { 4_000_000 }

  func stop() async throws -> BlobRef {
    BlobRef(type: "audio/mp4", data: Data(), name: "memo.m4a")
  }

  func close() {}
}
```

On Android, a class with the same name extends the generated class. Kotlin has no `deinit`, so override `onRelease()` to free resources when the object is released. In Kotlin signatures, a parameter or result of a class type uses the generated `RecorderSpec`:

```kotlin
/// file: android/com/example/Recorder.kt
package com.example

import dev.sveltenative.BlobRef
import dev.sveltenative.specs.RecorderSpec

class Recorder(name: String) : RecorderSpec() {
  override val level: Double get() = 0.0

  override suspend fun stop(): BlobRef = BlobRef("audio/mp4", ByteArray(0), "memo.m4a")

  override fun close() {}

  override fun onRelease() {}
}
```

### Lifecycle

Each JavaScript runtime creates a module on first use and drops it when the runtime goes away (a reload in development, for example).

## Native views

You declare a native view with `nativeView`, passing its props, its events with their details, and its methods as type arguments:

```ts
/// file: src/native.ts
import { nativeView } from "@sveltenative/core/native";
import WebSlider from "./WebSlider.svelte";

export const slider = nativeView<
  { value: number; min: number; max: number },
  { change: { value: number } },
  { reset: () => void }
>("Slider", { web: WebSlider });
```

Because nothing checks these types against your Swift or Kotlin, keep them in step by hand. At runtime, the host rejects any view, prop, or method it doesn't know, with an error that names it.

The view goes on an ordinary element, through an [attachment](https://svelte.dev/docs/svelte/@attach):

```svelte
<!--- file: Volume.svelte --->
<script lang="ts">
  import { slider } from "./native.ts";

  let volume = $state(40);
</script>

<div
  class="volume"
  {@attach slider(() => ({
    value: volume,
    min: 0,
    max: 100,
    onchange: (detail) => {
      volume = detail.value;
    },
  }))}
></div>
```

The core lays out the element as a normal box, and the native view, which fills its content box the way an `<iframe>` fills its own, also sizes the element. Its natural size (`intrinsicContentSize` on iOS, or its measured size on Android) becomes the element's content size, as a web component's size would on the web. If the element has children, the children size it instead. You can also override the size in CSS with a `width` or a `height`.

Props come from a function, so that the attachment runs once and the view isn't recreated on every change. When `volume` changes, only the props that changed go to the native side. Each event arrives at its matching `on` prop with its detail, and whatever that function returns goes back to the native code synchronously.

The view is destroyed when its element leaves the page.

### Binding a value

A generic component can't forward `bind:value`, which is why we recommend a small wrapper component for each view that takes a value:

```svelte
<!--- file: Slider.svelte --->
<script lang="ts">
  import { slider } from "./native.ts";

  let {
    value = $bindable(0),
    min = 0,
    max = 100,
  }: { value?: number; min?: number; max?: number } = $props();
</script>

<div
  class="slider"
  {@attach slider(() => ({
    value,
    min,
    max,
    onchange: (detail) => {
      value = detail.value;
    },
  }))}
></div>
```

...and then `<Slider bind:value={volume} />` works as you'd expect.

### Calling a view's methods

To call a view's methods, create a ref with `ref()` and pass it to the attachment as its second argument:

```svelte
<!--- file: Volume.svelte --->
<script lang="ts">
  import { slider } from "./native.ts";

  const volume = slider.ref();
</script>

<div
  class="volume"
  {@attach slider(() => ({ value: 40, min: 0, max: 100 }), volume)}
></div>
<button onclick={() => volume.reset()}>Reset</button>
```

A method defined with `Function` returns its value, while one defined with `AsyncFunction` returns a Promise. Calling a method while the view isn't mounted throws an error.

### Writing a view's native side

You define views in a module that uses a small DSL modeled on the [Expo Modules API](https://docs.expo.dev/modules/module-api/). On iOS, it looks like this:

```swift
/// file: ios/SliderModule.swift
import SvelteNative
import UIKit

final class SliderModule: Module {
  func definition() -> ModuleDefinition {
    Name("Sliders")

    View("Slider", SliderView.init) {
      Events("change")
      Prop("value") { (view: SliderView, value: Double) in view.model.value = value }
      Function("reset") { (view: SliderView) in view.reset() }
    }
  }
}
```

The view factory receives a `ViewContext`, whose `emit` sends an event to that view's element. A view's `Function` and `AsyncFunction` take the view as their first argument. The host reads the view's size after it applies props. When the size changes for another reason, call `invalidateSize()` on the context. For SwiftUI content, wrap it in `HostingView` (a `UIView` that reports the content's ideal size):

```swift
/// file: ios/SliderView.swift
import SvelteNative
import SwiftUI

final class SliderView: UIView {
  let model: SliderModel
  private let hosting: HostingView<SliderContent>

  init(context: ViewContext) {
    let model = SliderModel()
    self.model = model
    hosting = HostingView(SliderContent(model: model))
    super.init(frame: .zero)
    model.onChange = { value in context.emit("change", ["value": value]) }
    addSubview(hosting)
  }

  override var intrinsicContentSize: CGSize {
    hosting.intrinsicContentSize
  }

  // ...
}
```

The Kotlin side reads the same:

```kotlin
/// file: android/com/example/SliderModule.kt
package com.example

import dev.sveltenative.Module
import dev.sveltenative.ModuleDefinition

class SliderModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("Sliders")

      View("Slider", ::SliderView) {
        Events("change")
        Prop("value") { view: SliderView, value: Double -> view.value = value.toFloat() }
        Function("reset") { view: SliderView -> view.reset() }
      }
    }
}
```

Any Android `View` works, including a Compose view (`AbstractComposeView` or `ComposeView`). Props decode from JSON into the types you declare (`Decodable` types in Swift, and strings, numbers, booleans, lists, and maps in Kotlin). Event details encode back the same way. Props, functions, and `emit` run on the main thread, but an `AsyncFunction` runs off it.

## Linking the native code

The CLI finds every `.native.ts` file in your app's `src` folder and generates its native code. It compiles the Swift files in `ios/` and the Kotlin files in `android/` into the app, finds the class that implements each spec, and registers it at startup. A spec without an implementation fails the build for that platform.

Other settings go in a `sveltenative` field of your `package.json`:

```json
/// file: package.json
{
  "sveltenative": {
    "ios": { "modules": ["SliderModule"] },
    "android": {
      "modules": ["com.example.SliderModule"],
      "permissions": ["android.permission.VIBRATE"],
      "compose": true,
      "dependencies": ["androidx.compose.material3:material3:1.5.0"]
    }
  }
}
```

These keys are available:

- `ios.modules` and `android.modules`, the classes that define native views (fully qualified on Android)
- `ios.sources` and `android.sources`, to use a folder other than `ios` or `android`
- `ios.packages`, Swift packages to add (`url`, `version` or `exact`, and `products`)
- `ios.info`, keys to merge into `Info.plist` (such as a usage description)
- `android.dependencies`, Gradle coordinates to add
- `android.permissions`, permissions to add to the manifest
- `android.compose`, to turn on the Compose compiler

Because the CLI also reads the specs and this field from your app's direct dependencies, an npm package can ship native code with its TypeScript and work without setup.

If you'd rather write your own app delegate or activity, register the modules before the first view appears: call `registerNativeModules(DeviceModule.self)` and `registerModules(SliderModule.self)` on iOS, or `registerNativeModules("Device" to { DeviceModule() })` and `registerModules(::SliderModule)` on Android.

## The dev app

Because the generic dev app can't contain your native code, an app with native code gets a dev app of its own. `sveltenative dev ios android` builds it the first time, and rebuilds it whenever the native files or the specs change, before it launches the app. Changes to your components still reload instantly, as before.

## On the web

A module's web implementation is optional. The `web` option of `defineModule` points to a file whose default export implements the spec, with an `observe` function that starts an event and returns its stop function:

```ts
/// file: src/device.web.ts
import type { WebModule } from "@sveltenative/core/native";
import type { Device } from "./device.native.ts";

export default {
  haptic: () => {
    navigator.vibrate(10);
  },
  battery: async () => 1,
  observe: (type, emit) => {
    let count = 0;
    const timer = setInterval(() => emit({ count: ++count }), 1000);
    return () => clearInterval(timer);
  },
} satisfies WebModule<Device>;
```

For an `Observed` property, the web implementation has a getter, and `observe` receives the property's name with a function to call when the value changes. Stream methods return a `ReadableStream`, and methods that take an `AbortSignal` receive one.

For a class, the web file also exports a class with the same name, which can extend `NativeObject` and implement `observe` for its events. Without one, `new` throws a `NotSupportedError`.

The web build bundles this file, but native builds leave it out. Without a web implementation, `Device.supported` is `false` on the web, where a call throws a `NotSupportedError` naming the missing function.

Because there's no native code on the web, `nativeView` requires a `web` component. The attachment mounts it into the element and gives it the same props, including the `on` props. Its exports are the view's methods:

```svelte
<!--- file: WebSlider.svelte --->
<script lang="ts">
  let {
    value,
    min,
    max,
    onchange,
  }: {
    value: number;
    min: number;
    max: number;
    onchange?: (detail: { value: number }) => unknown;
  } = $props();

  export function reset() {
    onchange?.({ value: min });
  }
</script>

<input
  type="range"
  {min}
  {max}
  {value}
  oninput={(event) => onchange?.({ value: event.currentTarget.valueAsNumber })}
/>
```

## Testing

[Headless tests](headless-tests) accept every native view and module without native code. They record each call in `app.natives.log` and accept stubs that answer for a module:

```ts
/// file: src/App.test.ts
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

it("binds the slider and reads the battery", async () => {
  const app = render(App, {
    modules: { Device: { battery: async () => 0.5 } },
  });

  const slider = app.natives.view("Slider");
  expect(slider.props.value).toBe(40);
  app.natives.emit(slider, "change", { value: 64 });
  expect(slider.props.value).toBe(64);

  app.tap(app.byText("Tap"));
  expect(app.natives.log).toContainEqual({
    name: "Device",
    method: "haptic",
    args: ["medium"],
  });

  await app.destroy();
});
```

`app.natives.emit` sends an event to a view, or to every user of a module when you pass its name, and returns what the app's handler returned. Emitting the name of an `Observed` property, as in `app.natives.emit("Device", "taps")`, tells the app that its value changed. A stub for a stream can return a `ReadableStream` or an async generator. The generator's `finally` block runs when the reader cancels. Aborted calls reject without waiting for an asynchronous stub, which receives the real `AbortSignal` and function arguments. Without a stub, a function returns `undefined`, and `app.natives.isObserved("Device", "tick")` tells you whether anything listens. Stubs for a view's methods go in the `views` option, the same way module stubs go in `modules`. Because headless views have no size, `app.natives.resize(slider, 200, 31)` gives a view the natural size that a device would report.

A stub for a class is a class under the module's stubs (as in `modules: { Device: { Recorder: class { stop = async () => new File([], "memo.m4a") } } }`). Its methods and properties stand in for the objects that the app creates. When a stub returns an instance of the class, even inside an array or a record, the app receives it as a `Recorder`.

`app.natives.emit` and `app.natives.isObserved` also accept a native object, or the stub instance behind it, as in `app.natives.emit(recorder, "clipped", -3)`. Emitting the name of an `Observed` property tells the app that the object's value changed.

## Accessibility

The core exposes the element as an embedded object. Because the screen reader reaches the native view itself, a SwiftUI or Compose control brings its own label and actions. Give it a label on the native side (with `accessibilityLabel` or `contentDescription`), since an `aria-label` on the element only names the element. The element's children follow the native view in the screen reader's order.
