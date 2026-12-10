---
title: Custom native code
---

When HTML and `@sveltenative/ui` don't cover what you need, you can write the native part yourself. A _native view_ is a UIKit, SwiftUI, Android View, or Compose view that sits in your layout like an element. A _native module_ is a set of functions and events (haptics, a share sheet, or a vendor SDK) that your components call from JavaScript.

Both start in TypeScript, where you declare their names and types once:

```ts
/// file: src/native.ts
import { nativeModule, nativeView } from "@sveltenative/core/native";
import WebSlider from "./WebSlider.svelte";

export const slider = nativeView<
  { value: number; min: number; max: number },
  { change: { value: number } }
>("Slider", { web: WebSlider });

export const Device = nativeModule<
  {
    haptic: (style: "light" | "medium" | "heavy") => void;
    battery: () => Promise<number>;
  },
  { tick: { count: number } }
>("Device");
```

Type arguments come in pairs: the props or functions first, then the events with their details. Because nothing checks these types against your Swift or Kotlin, keep them in step by hand. At runtime the host has the final word: a view, module, or function it doesn't know fails with an error that names it.

## Native views

A native view goes on an ordinary element, through an [attachment](https://svelte.dev/docs/svelte/@attach):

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

<style>
  .volume {
    height: 44px;
  }
</style>
```

The element is a normal box (CSS sizes it and the core lays it out), and the native view fills its content box, the way an `<iframe>` fills its own. Because a native view can't size itself, give the element a height (and a width, if the layout doesn't provide one).

Props come from a function, so that the attachment runs once and the view isn't recreated on every change. When `volume` changes, only the props that changed go to the native side. Each event arrives at the matching `on` prop with its detail, and whatever that function returns goes back to the native code synchronously.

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

## Native modules

A module is an object whose methods call the native side:

```svelte
<script lang="ts">
  import { Device } from "./native.ts";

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

A function that the native side defines with `Function` returns its value synchronously, while one defined with `AsyncFunction` returns a Promise. Errors thrown on the native side either reject the Promise or throw from the call.

Because `Device.on` returns a cleanup function, it fits in `$effect`. The native side starts producing an event when the first listener arrives and stops when the last one leaves, which means a sensor or a timer only runs while something listens.

## Writing the native side

Each platform gets a small DSL modeled on the [Expo Modules API](https://docs.expo.dev/modules/module-api/), where a module declares its name, functions, events, and views. On iOS, it looks like this:

```swift
/// file: ios/DeviceModule.swift
import SvelteNative
import UIKit

final class DeviceModule: Module {
  private var timer: Timer?
  private var count = 0

  func definition() -> ModuleDefinition {
    Name("Device")
    Events("tick")

    Function("haptic") { (style: String) in
      UIImpactFeedbackGenerator(style: style == "heavy" ? .heavy : .light).impactOccurred()
    }

    AsyncFunction("battery") { () async -> Double in
      await MainActor.run {
        UIDevice.current.isBatteryMonitoringEnabled = true
        return Double(UIDevice.current.batteryLevel)
      }
    }

    OnStartObserving("tick") { [unowned self] in
      timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [unowned self] _ in
        MainActor.assumeIsolated {
          count += 1
          emit("tick", ["count": count])
        }
      }
    }

    OnStopObserving("tick") { [unowned self] in
      timer?.invalidate()
    }

    View("Slider", SliderView.init) {
      Events("change")
      Prop("value") { (view: SliderView, value: Double) in view.model.value = value }
    }
  }
}
```

The view factory receives a `ViewContext`, whose `emit` sends an event to that view's element. For SwiftUI content, wrap it in `HostingView`, which is a `UIView`:

```swift
/// file: ios/SliderView.swift
import SvelteNative
import SwiftUI

final class SliderView: UIView {
  let model = SliderModel()

  init(context: ViewContext) {
    super.init(frame: .zero)
    model.onChange = { value in context.emit("change", ["value": value]) }
    let hosting = HostingView(SliderContent(model: model))
    hosting.frame = bounds
    hosting.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(hosting)
  }

  // ...
}
```

The Kotlin side reads the same:

```kotlin
/// file: android/com/example/DeviceModule.kt
package com.example

import dev.sveltenative.Module
import dev.sveltenative.ModuleDefinition

class DeviceModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("Device")
      Events("tick")

      Function("haptic") { style: String -> vibrate(style) }

      AsyncFunction("battery") { -> readBattery() }

      OnStartObserving("tick") { startTicking() }
      OnStopObserving("tick") { stopTicking() }

      View("Slider", ::SliderView) {
        Events("change")
        Prop("value") { view: SliderView, value: Double -> view.value = value.toFloat() }
      }
    }

  // ...
}
```

Any Android `View` works, including a Compose view (`AbstractComposeView` or `ComposeView`). A module's `context` and `activity` give you what Android APIs usually need.

Arguments and props decode from JSON into the types you declare (`Decodable` types in Swift, and strings, numbers, booleans, lists, and maps in Kotlin). Return values and event details encode back the same way.

### Threads

JavaScript runs on the main thread, so `Function`, props, and `emit` run there too, synchronously, which means a native call can't make JavaScript wait on a round trip. Keep them quick, since a slow `Function` holds up the frame. Anything slow (a network request, a file read, or a database query) belongs in an `AsyncFunction`, which runs off the main thread (an `async` closure in Swift, a coroutine on `Dispatchers.Default` in Kotlin) and resolves its Promise back on the main thread.

### Lifecycle

Each JavaScript runtime creates its modules the first time something uses them, and destroys them when the runtime goes away (on a reload in development, for example), which runs `OnDestroy`. A view lives from its element's attachment to the element's removal, and when it's destroyed, `OnDestroy` inside `View` runs.

## Linking the native code

Tell the CLI where the native code lives in a `sveltenative` field of your `package.json`:

```json
/// file: package.json
{
  "sveltenative": {
    "ios": { "modules": ["DeviceModule"] },
    "android": {
      "modules": ["com.example.DeviceModule"],
      "permissions": ["android.permission.VIBRATE"],
      "compose": true,
      "dependencies": ["androidx.compose.material3:material3:1.5.0"]
    }
  }
}
```

The CLI compiles the Swift files in `ios/` and the Kotlin files in `android/` into the app and registers each listed module at startup. These keys are available:

- `ios.modules` and `android.modules`, the classes to register (fully qualified on Android)
- `ios.sources` and `android.sources`, to use a folder other than `ios` or `android`
- `ios.packages`, Swift packages to add (`url`, `version` or `exact`, and `products`)
- `ios.info`, keys to merge into `Info.plist` (such as a usage description)
- `android.dependencies`, Gradle coordinates to add
- `android.permissions`, permissions to add to the manifest
- `android.compose`, to turn on the Compose compiler

Because the CLI reads the same field from your app's direct dependencies, an npm package can ship native code with its TypeScript and work without setup.

If you'd rather write your own app delegate or activity, call `SvelteNativeView.register(DeviceModule.self)` on iOS or `SvelteNativeView.register(::DeviceModule)` on Android before the first view appears.

## The dev app

Because the generic dev app can't contain your native code, an app with native code gets a dev app of its own. `sveltenative dev ios android` builds it the first time, and rebuilds it whenever the native files change, before it launches the app. Changes to your components still reload instantly, as before.

## On the web

Because there's no native code on the web, `nativeView` requires a `web` component. The attachment mounts it into the element and gives it the same props, `on` props included:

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
</script>

<input
  type="range"
  {min}
  {max}
  {value}
  oninput={(event) => onchange?.({ value: event.currentTarget.valueAsNumber })}
/>
```

A module's web implementation is optional. Without one, a call on the web throws an error that names the missing function. With one, the functions stand in for the native ones and each event gets a start function that returns its stop function:

```ts
export const Device = nativeModule<DeviceFunctions, DeviceEvents>("Device", {
  web: {
    functions: {
      haptic: () => {
        navigator.vibrate(10);
      },
      battery: async () => 1,
    },
    events: {
      tick: (emit) => {
        let count = 0;
        const timer = setInterval(() => emit({ count: ++count }), 1000);
        return () => clearInterval(timer);
      },
    },
  },
});
```

## Testing

[Headless tests](headless-tests) accept every native view and module without native code. They record each call in `app.natives.log`, and you can pass stubs that answer for a module:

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

  app.click(app.byText("Tap"));
  expect(app.natives.log).toContainEqual({
    name: "Device",
    method: "haptic",
    args: ["medium"],
  });

  await app.destroy();
});
```

`app.natives.emit` sends an event to a view, or to every user of a module when you pass its name, and returns what the app's handler returned. `app.natives.isObserved("Device", "tick")` tells you whether anything listens; a function without a stub returns `undefined`.

## Accessibility

The core exposes the element as an embedded object, and because the screen reader reaches the native view itself, a SwiftUI or Compose control brings its own label and actions. Give it a label on the native side (with `accessibilityLabel` or `contentDescription`), since an `aria-label` on the element only names the element.

## Limits

- anything you'd call on a view goes through props or a module, because a view has no imperative methods yet
- a view can't size itself, which is why CSS must give its element a size
- on Android, children of the element aren't reachable with TalkBack
