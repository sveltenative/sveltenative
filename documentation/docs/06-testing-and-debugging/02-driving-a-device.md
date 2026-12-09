---
title: Driving a device
---

During development, every device runs your app from the same Vite dev server. The `sveltenative` command can drive any of them (tap, type, scroll, take a screenshot, or read the layout). Start the server with the devices you want:

```sh
pnpm sveltenative dev ios android web
```

Each platform you name connects one _device_:

- `ios` launches the dev app on the booted iOS simulator
- `android` launches the dev app on the running Android emulator
- `web` opens the web build in a headless Chromium page
- `headless` runs the app in Node with the Rust core, as [headless tests](headless-tests) do

The dev app loads your code from the server, so you don't rebuild anything native while you work. To pick a simulator or emulator, see [Devices and simulators](devices-and-simulators). When you save a file, Svelte's hot module replacement updates every connected device at once.

## Finding the devices

Leave the dev server running and use a second terminal for everything else. `sveltenative dev` writes its address to `.sveltenative/dev.json`. The other commands read it from there, which lets them find the server from anywhere in your app:

```sh
pnpm sveltenative devices
```

This lists each connected device by its name and platform. A simulator or emulator connects under its own name, the web page as `chromium`, and the headless host as `headless`.

## Running operations

`sveltenative drive` sends one operation to a device and prints the result:

```sh
pnpm sveltenative drive tap "text=Add" --on ios
pnpm sveltenative drive type input "Buy milk\n" --on ios
pnpm sveltenative drive tree main --on ios
pnpm sveltenative drive screenshot --on ios --out add.png
```

`--on` takes a platform (`ios`, `android`, `web`, or `headless`) or one device: a simulator by name or UDID, or an emulator by its AVD name or serial. If you have only one device connected, you can leave it out. A selector is either a CSS selector (matched by the core's own selector engine) or `text=` followed by an element's exact text.

The operations run inside the app. Because every device answers the same ones, the same script drives the web build, the iOS app, and the Android app. A tap goes through the host's own touch handling (hit testing, the pressed state, and then the events), just as a finger would. [Driver operations](driver) lists every one, but these are the ones you'll use most:

- `tap`, `type`, and `scroll` act as the user would
- `tree`, `layout`, and `styles` show what the core laid out and computed
- `a11y` and `reader` show the accessibility tree, as the core computes it and as the platform's screen reader sees it
- `screenshot` saves a PNG of what the device drew
- `logs` prints recent console output; `eval` runs an expression inside the app
- `prefer` switches dark mode, the text size, or reduced motion without opening the device's settings
- `clock` pauses or advances time, which lets you inspect an animation halfway through

Some devices can't answer every operation. The headless host, for example, has no screenshots and no screen reader, and only the web page and the headless host can change their viewport size with `prefer`.

## Debugging with the driver

When something looks wrong on one platform, compare it with another. Because the core computes styles the same way everywhere, `styles` should agree across devices. The same goes for `layout` wherever text doesn't decide a size (each platform measures text with its own engine). A difference points to where the problem is:

```sh
pnpm sveltenative drive styles .card padding font-size --on ios
pnpm sveltenative drive styles .card padding font-size --on web
```

If the computed values match but the screenshots don't, the difference is in how a platform draws, rather than in your CSS. [Known differences](known-differences) may already list it.

Driving works through the dev server. A [release build](building-for-release) loads the driver only when you build it with `--driver`, which lets you test the release app before you ship a build without the driver.

The [CLI reference](cli) lists the options for `dev`, `devices`, and `drive`.
