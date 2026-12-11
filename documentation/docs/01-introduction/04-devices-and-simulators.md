---
title: Devices and simulators
---

`sveltenative dev` runs one Vite dev server that any number of _devices_ can connect to. Each device runs your app from the same module graph, so a save updates all of them at once. There are four kinds:

- `ios` is the Svelte Native dev app on an iOS simulator
- `android` is the dev app on an Android emulator
- `web` is a headless Chromium page, which runs the web version of the app
- `headless` runs the app in Node, where the Rust core lays it out with fixed text metrics instead of a platform's text engine

Name each kind of device you want:

```sh
pnpm sveltenative dev ios android web
```

A browser tab that you open at the dev server's address shows the web version too, but it isn't a device: the driver commands below can't reach it.

## iOS simulators

Because iOS simulators run only on a Mac, Windows developers use the `android`, `web`, and `headless` devices instead.

`ios` launches the dev app on the booted simulator. If more than one is booted, or you want one that isn't, name it with `--on` (by name or by UDID). The command boots it if it needs to. If this is the first launch on a simulator, or the first launch after you update Svelte Native, the command builds the dev app and installs it:

```sh
pnpm sveltenative dev ios --on "iPhone 17"
```

Use `xcrun simctl list devices` to list the simulators you have, and open Xcode's Devices and Simulators window to create new ones. Svelte Native needs iOS 26 or later.

## Android emulators

Start one first (from Android Studio's Device Manager, or with `emulator -avd <name>`), because `android` launches the dev app on a running emulator. If more than one is running, pick one with `--on`, by its AVD name or by its serial from `adb devices`:

```sh
pnpm sveltenative dev android --on emulator-5556
```

The command also runs `adb reverse` for the dev server's port, so that the emulator reaches the server at `localhost` like the simulator does. Svelte Native needs Android 9 (API level 28) or later.

If more than one simulator or more than one emulator is running, you can launch on one of each from one dev server by passing `--on` once for each:

```sh
pnpm sveltenative dev --on "iPhone 17" --on emulator-5556
```

> [!NOTE]
> The dev app runs on simulators and emulators. To try the app on a phone, [build it for release](building-for-release).

## Web and headless

The `web` and `headless` devices have no window. They're useful when you want to check a change without a simulator running. Both run each custom native module and view on its web implementation, the same way the web build does. `sveltenative drive` and `sveltenative verify` work on them as they do on a phone, with the `web` device for Chromium and the `headless` device for the core. To run the core in a test without a dev server, see [headless tests](headless-tests).

The `web` device runs Playwright's Chromium headless shell. The first time you connect it, the command downloads the shell into Playwright's cache, which takes about 200 MB on disk. Later runs reuse that copy.

## Seeing what's connected

While the dev server runs, other `sveltenative` commands in the same directory talk to it. `sveltenative devices` lists the connected devices, with each one's name and platform:

```sh
pnpm sveltenative devices
```

`sveltenative drive` runs a single operation on a device, such as a tap, a screenshot, or a dump of the accessibility tree. `sveltenative verify` checks every device in light mode, dark mode, and at the largest text size. Both take `--on` to target one device by name or platform. [Driving a device](driving-a-device) and [verifying an app](verifying-an-app) cover them.
