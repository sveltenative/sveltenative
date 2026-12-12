---
title: Custom native code
---

When HTML and `@nativium/ui` don't cover what you need, you can write the native part yourself. A _native module_ is a set of functions and events (haptics, a share sheet, or a vendor SDK) that your components call from JavaScript. A _native view_ is a UIKit, SwiftUI, Android View, or Compose view that sits in your layout like an element.

## Native modules

You write a module as a TypeScript interface (the module's spec) in a file whose name ends in `.native.ts`. From that spec, the CLI generates the Swift protocol and the Kotlin class your native code implements. The Vite plugin generates the JavaScript that calls them:

```ts
/// file: src/device.native.ts
import { defineModule, type Event, type Int } from "@nativium/svelte/native";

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

> [!NOTE]
> `@nativium/svelte/native` exports everything in [`@nativium/core/native`](nativium-core-native), with a `defineView` that returns a Svelte component. An app without Svelte imports from `@nativium/core/native`, whose `defineView` returns an object with a `mount` function.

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
import Nativium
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

import dev.nativium.specs.DeviceObservable
import dev.nativium.specs.DeviceSpec
import dev.nativium.specs.ImpactStyle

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
import type { Event, Observed } from "@nativium/svelte/native";
import { defineModule, NativeObject } from "@nativium/svelte/native";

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
import Nativium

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

import dev.nativium.BlobRef
import dev.nativium.specs.RecorderSpec

class Recorder(name: String) : RecorderSpec() {
  override val level: Double get() = 0.0

  override suspend fun stop(): BlobRef = BlobRef("audio/mp4", ByteArray(0), "memo.m4a")

  override fun close() {}

  override fun onRelease() {}
}
```

### Lifecycle

Each JavaScript runtime creates a module on first use and drops it when the runtime goes away (a reload in development, for example).

### Workers

A module is available in [Web Workers](workers) only when its spec opts in with `workers: true`:

```ts
/// file: src/hasher.native.ts
import { defineModule } from "@nativium/svelte/native";

export interface Hasher {
  /** Hashes bytes and returns the hex digest. */
  digest(data: Uint8Array): Promise<string>;
  /** Adds numbers. */
  sum(values: Array<number>): number;
}

export default defineModule<Hasher>("Hasher", { workers: true });
```

Without it, calling the module in a worker throws a `NotSupportedError`.

Each worker gets its own instance of the module, separate from the page's. In a worker, synchronous functions, getters, `observe`, and the `emit` functions run on that worker's thread, while asynchronous functions still run off it and settle their Promise back on the worker's thread. Because one module type can now run on several threads at once, the generated Swift protocol isn't `@MainActor`: it conforms to `NativeWorkerModule`, which requires `Sendable`. You make the module's own state safe to share (with a `Mutex` in Swift or the `java.util.concurrent` types in Kotlin, for example). You move UIKit and View work to the main thread yourself.

The build reports an error if a spec with `workers: true` declares permissions, native objects, callbacks, or streams, or if it is a view. On the web, the module's `web` implementation loads in the worker too.

### Permissions

A module declares the permissions it needs in `permissions`, which maps each permission's name to its purpose string. A member whose doc comment has `@requires` and the name asks for that permission before it runs:

```ts
/// file: src/contacts.native.ts
import { defineModule } from "@nativium/svelte/native";

export interface Contacts {
  /**
   * Counts the people in the address book.
   * @requires contacts
   */
  count(): Promise<number>;
}

export default defineModule<Contacts>("Contacts", {
  permissions: { contacts: "Count the people in your address book" },
});
```

The generated Swift protocol and Kotlin class get two more methods, `permissionState(name:)` and `requestPermission(name:)`. Both are asynchronous and return `granted`, `denied`, or `prompt`. When code calls a member that requires a permission (it must return a Promise), the runtime checks the permission's state and asks the user if it's `prompt`. If the permission still isn't granted, the call rejects with `NotAllowedError` and the member doesn't run.

The web's permission list also includes these names: `navigator.permissions.query({ name: "contacts" })` answers from `permissionState`. Each `PermissionStatus` fires `change` when a request changes the state, or when the app comes back to the foreground with a different state. Because the TypeScript types of `PermissionName` can't be extended, you cast the name (`"contacts" as PermissionName`).

For each permission in `ios.purposes` (such as `{ "contacts": "NSContactsUsageDescription" }`), the package's `package.json` names the `Info.plist` key. The build writes the purpose string under that key, which an app can replace through `permissions` in `nativium()`. On Android, the package lists the permission in `android.manifest.permissions`.

On the web, a module's `web` implementation can answer with its own `permissionState` and `requestPermission` methods; without them, the runtime treats its permissions as granted.

`@nativium/svelte/native` also exports three functions that work with these names and with the web's own:

- `permissionDetails(name)` returns the state together with `canAsk`, `limited`, `provisional`, `precise`, and `background`
- `requestPermission(name)` asks for a permission without calling the API that needs it and returns the new state
- `openPermissionSettings()` opens the app's page in the system settings, where the user can change a permission they refused. On the web, it rejects with a `NotSupportedError`.

## Native views

A native view is a spec too. You declare it in a `.native.ts` file with `defineView`, and its interface lists the view's props, events, and methods:

```ts
/// file: src/slider.native.ts
import type { Bindable, Event } from "@nativium/svelte/native";
import { defineView } from "@nativium/svelte/native";

export interface SliderChange {
  value: number;
}

export interface Slider {
  props: { value: Bindable<number>; min: number; max: number; label: string };
  events: { change: Event<SliderChange> };
  methods: { reset(): void };
}

export const { attach: slider, Component: SliderView } = defineView<Slider>(
  "Slider",
  { web: async () => import("./WebSlider.svelte") },
);
```

Props, event details, and method parameters take the same types as a module's functions. The CLI generates the native side's types from the spec, and the build fails when the Swift or Kotlin code doesn't match them.

`defineView` returns a component and an attachment for the view:

```svelte
<!--- file: Volume.svelte --->
<script lang="ts">
  import { SliderView } from "./slider.native.ts";

  let volume = $state(40);
  let slider: ReturnType<typeof SliderView>;
</script>

<SliderView
  bind:this={slider}
  bind:value={volume}
  min={0}
  max={100}
  label="Volume"
  class="volume"
/>
<button onclick={() => slider.reset()}>Reset</button>
```

The component renders a `<div>` that holds the native view, and it passes its other attributes (such as `class`, `style`, and `aria-label`) to that `<div>`. Each event arrives at its matching `on` prop (`onchange` for `change`) with its detail. When an event declares a result, as in `Event<Detail, boolean>`, the handler's return value goes back to the native code synchronously.

The core lays out the element as a normal box, and the native view, which fills its content box the way an `<iframe>` fills its own, also sizes the element. Its natural size (`intrinsicContentSize` on iOS, or its measured size on Android) becomes the element's content size, as a web component's size would on the web. If the element has children, the children size it instead. You can also override the size in CSS with a `width` or a `height`.

When a prop changes, the native side receives all of the props in one call, along with a set that marks the ones that changed. The view is destroyed when its element leaves the page.

### Binding a value

`Bindable<number>` makes a prop work with `bind:`. When the native side emits the `change` event, the component writes the field of the event's detail that has the prop's name back to the bound value. To bind through another event, name it, as in `Bindable<number, "input">`.

### Calling a view's methods

The component exports the view's methods, which you call through `bind:this`, as `slider.reset()` does above. Each method returns its value (a Promise if it is an `async` method). Calling a method while the view isn't mounted throws an error.

### Using the attachment

To put the view on an element that you write yourself, use the [attachment](https://svelte.dev/docs/svelte/@attach). To call the view's methods, create a ref with `ref()` and pass it as the attachment's second argument:

```svelte
<!--- file: Volume.svelte --->
<script lang="ts">
  import { slider } from "./slider.native.ts";

  let volume = $state(40);
  const ref = slider.ref();
</script>

<div
  class="volume"
  {@attach slider(
    () => ({
      value: volume,
      min: 0,
      max: 100,
      label: "Volume",
      onchange: (detail) => {
        volume = detail.value;
      },
    }),
    ref,
  )}
></div>
<button onclick={() => ref.reset()}>Reset</button>
```

Props come from a function, so that the attachment runs once and the view isn't recreated on every change.

### Writing a view's native side

On iOS, you can write the view in SwiftUI or UIKit. In SwiftUI, the view conforms to the generated `SliderContentSpec`:

```swift
/// file: ios/SliderContent.swift
import Nativium
import SwiftUI

struct SliderContent: SliderContentSpec {
  let props: SliderObservableProps
  let events: SliderEvents

  var body: some View {
    let value = Binding(
      get: { props.value },
      set: { next in
        props.value = next
        events.change(SliderChange(value: next))
      })
    Slider(value: value, in: props.min...max(props.min, props.max))
      .accessibilityLabel(props.label)
  }

  static func reset(props: SliderObservableProps, events: SliderEvents) {
    props.value = props.min
    events.change(SliderChange(value: props.min))
  }
}
```

`SliderObservableProps` is an `@Observable` class that holds the current props, so the body redraws when one of them changes. `SliderEvents` has a method for each event. For an event with a result, that method returns the app's answer, or `nil` when nothing answered. Because a SwiftUI view is a value, the view's methods are static functions that receive the same props and events. The host shows the content in a `HostingView`, which reports the content's ideal size.

A UIKit view is a `UIView` subclass that conforms to `SliderViewSpec`. Along with the events it gets in its initializer, `update` receives the props with the set of the ones that changed (all of them on the first call):

```swift
/// file: ios/SliderView.swift
import Nativium
import UIKit

final class SliderView: UISlider, SliderViewSpec {
  private let events: SliderEvents

  init(events: SliderEvents) {
    self.events = events
    super.init(frame: .zero)
    addAction(
      UIAction { [unowned self] _ in
        self.events.change(SliderChange(value: Double(value)))
      }, for: .valueChanged)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func update(_ props: SliderProps, changed: SliderProps.Changed) {
    if changed.contains(.min) { minimumValue = Float(props.min) }
    if changed.contains(.max) { maximumValue = Float(props.max) }
    if changed.contains(.value) { value = Float(props.value) }
    if changed.contains(.label) { accessibilityLabel = props.label }
  }

  func reset() {
    value = minimumValue
    events.change(SliderChange(value: Double(minimumValue)))
  }
}
```

On Android, a Compose view is an `object` (or a class without parameters) that implements `SliderContentSpec`:

```kotlin
/// file: android/com/example/SliderContent.kt
package com.example

import androidx.compose.material3.Slider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.nativium.specs.SliderChange
import dev.nativium.specs.SliderContentSpec
import dev.nativium.specs.SliderEvents
import dev.nativium.specs.SliderProps

object SliderContent : SliderContentSpec {
  @Composable
  override fun Content(props: SliderProps, events: SliderEvents) {
    Slider(
      value = props.value.toFloat(),
      onValueChange = { events.change(SliderChange(it.toDouble())) },
      valueRange = props.min.toFloat()..props.max.toFloat(),
      modifier = Modifier.semantics { contentDescription = props.label },
    )
  }

  override fun reset(props: SliderProps, events: SliderEvents) {
    events.change(SliderChange(props.min))
  }
}
```

The content recomposes whenever a prop changes. An Android `View` works like a UIKit view: it's a subclass that takes `(context: Context, events: SliderEvents)` and implements `SliderViewSpec`, whose `update(props, changed)` receives a `SliderChanges` with a flag for each prop.

Write one implementation of each view per platform. Props, events, and methods all run on the main thread, including async methods, which run on the main actor in Swift and on `Dispatchers.Main.immediate` in Kotlin. When the view's natural size changes without a prop change, call `events.invalidateSize()`.

## Linking the native code

The CLI finds every `.native.ts` file in your app's `src` folder and generates its native code. It compiles the Swift files in `ios/` and the Kotlin files in `android/` into the app, finds the code that implements each spec, and registers it at startup. If a spec has no implementation on a platform it targets, the build fails for that platform. A Compose view also turns on the Compose compiler.

Other settings go in a `nativium` field of your `package.json`, with the keys that `native` takes in `nativium()` (see [Native settings](building-for-release#native-settings)). `ios.sources` and `android.sources` use a folder other than `ios` or `android`:

```json
/// file: package.json
{
  "nativium": {
    "android": {
      "manifest": { "permissions": ["android.permission.VIBRATE"] },
      "dependencies": ["androidx.compose.material3:material3:1.5.0"]
    }
  }
}
```

Because the CLI also reads the specs and this field from your app's direct dependencies, an npm package can ship its native code with its TypeScript and work without setup. Because a release build links a package's native code and settings only when the app imports one of its specs, a package costs nothing when the app installs it and never imports it.

If you'd rather write your own app delegate or activity, register the specs before the first view appears. Each view registers through its generated `ViewModule` class: call `registerNativeModules(DeviceModule.self, SliderViewModule.self)` on iOS, or `registerNativeModules("Device" to { DeviceModule() }, "Slider" to { SliderViewModule() })` on Android.

## The dev app

Because the generic dev app can't contain your native code, an app with native code gets a dev app of its own. `nativium dev ios android` builds it the first time, and rebuilds it whenever the native files or the specs change, before it launches the app. Changes to your components still reload instantly, as before.

## On the web

A module's web implementation is optional. The `web` option of `defineModule` points to a file whose default export implements the spec, with an `observe` function that starts an event and returns its stop function:

```ts
/// file: src/device.web.ts
import type { WebModule } from "@nativium/svelte/native";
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

For an `Observed` property, the web implementation has a getter. `observe` receives the property's name, along with a function to call when the value changes. Stream methods return a `ReadableStream`, and methods that take an `AbortSignal` receive one.

For a class, the web file also exports a class with the same name, which can extend `NativeObject` and implement `observe` for its events. Without one, `new` throws a `NotSupportedError`.

The web build bundles this file. Dev builds include it as well, since the headless device and headless tests run it, but release builds for iOS and Android leave it out. Without a web implementation, `Device.supported` is `false` on the web, where a call throws a `NotSupportedError` naming the missing function.

Because there's no native code on the web, `defineView` requires a `web` component. The component or the attachment mounts it into the element and gives it the same props, including the `on` props. Its exports are the view's methods:

```svelte
<!--- file: WebSlider.svelte --->
<script lang="ts">
  let {
    value,
    min,
    max,
    label,
    onchange,
  }: {
    value: number;
    min: number;
    max: number;
    label: string;
    onchange?: (detail: { value: number }) => unknown;
  } = $props();

  export function reset() {
    onchange?.({ value: min });
  }
</script>

<input
  type="range"
  aria-label={label}
  {min}
  {max}
  {value}
  oninput={(event) => onchange?.({ value: event.currentTarget.valueAsNumber })}
/>
```

## Testing

[Headless tests](headless-tests) run each module and view on its web implementation, the same one the web build ships, unless the test passes a stub for it. A stub replaces the web implementation. The harness records each call to a stubbed module or view in `app.natives.log`. An empty stub, such as `views: { Slider: {} }`, records a view's props and calls without mounting its web component.

```ts
/// file: src/App.test.ts
import { render } from "@nativium/svelte/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

it("binds the slider and reads the battery", async () => {
  const app = render(App, {
    modules: { Device: { battery: async () => 0.5 } },
    views: { Slider: {} },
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

`app.natives.emit` sends an event to a view, or to every user of a module when you pass its name, and returns what the app's handler returned. Emitting the name of an `Observed` property, as in `app.natives.emit("Device", "taps")`, tells the app that its value changed. A stub for a stream can return a `ReadableStream` or an async generator. The generator's `finally` block runs when the reader cancels. Aborted calls reject without waiting for an asynchronous stub, which receives the real `AbortSignal` and function arguments. If a module has no stub and no web implementation, its functions return `undefined`. Use `app.natives.isObserved("Device", "tick")` to find out whether anything listens. Stubs for a view's methods go in the `views` option, the same way module stubs go in `modules`. As in Swift and Kotlin, a view's method can change its props. The stub runs with `this` set to a `HeadlessViewContext`, which holds the view's current `props` and an `emit` function that fires the view's events, so that `reset() { this.emit("change", { value: this.props.min }) }` moves a bound value back to the minimum. The log also records each `update` of a view, with a bit mask of the props that changed and all of the props. Because headless views have no size, `app.natives.resize(slider, 200, 31)` gives a view the natural size that a device would report.

A stub for a class is a class under the module's stubs (as in `modules: { Device: { Recorder: class { stop = async () => new File([], "memo.m4a") } } }`). Its methods and properties stand in for the objects that the app creates. When a stub returns an instance of the class, even inside an array or a record, the app receives it as a `Recorder`.

`app.natives.emit` and `app.natives.isObserved` also accept a native object, or the stub instance behind it, as in `app.natives.emit(recorder, "clipped", -3)`. Emitting the name of an `Observed` property tells the app that the object's value changed.

Headless tests answer permissions themselves. Every permission starts as `prompt`, which a request leaves unchanged, as if the user dismissed the prompt, so a member that requires it rejects with `NotAllowedError`. `app.permissions.set("contacts", "granted")` changes a permission's state and fires `change` on its `PermissionStatus` objects. `app.permissions.prompted` lists the permissions that the app asked for, in order, and `app.permissions.settingsOpened` counts the calls to `openPermissionSettings()`.

## Accessibility

The core exposes the element as an embedded object. Because the screen reader reaches the native view itself, a SwiftUI or Compose control brings its own label and actions. Give it a label on the native side (with `accessibilityLabel` or `contentDescription`), since an `aria-label` on the element only names the element. The element's children follow the native view in the screen reader's order.
