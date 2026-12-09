---
title: Command line interface
---

Run the `sveltenative` command from your app's directory. `sveltenative dev` starts the Vite dev server and connects the devices you ask for. The other commands talk to that server, so they work while it's running:

```sh
pnpm sveltenative dev ios
```

<!-- generated: cli -->

## sveltenative dev

Starts the Vite dev server for the app in the current directory and connects a device on each platform you name (`ios`, `android`, `web`, or `headless`). For `ios` and `android`, it launches the dev app on the running simulator or emulator.

```sh
sveltenative dev [platforms...]
```

Options:

- `--on <device>`: Picks one device by its simulator name or UDID, or by its emulator AVD name or `adb` serial. `dev` launches the dev app on that device, while `drive` and `verify` run against it. Repeat it in `dev` to pick one device per platform, or in `verify` to check several. `drive` and `verify` also accept a platform (`ios`, `android`, `web`, or `headless`) in place of a device.
- `--port <port>`: Uses the dev server on this port instead of the one recorded in `.sveltenative/dev.json`.

## sveltenative devices

Lists the devices connected to the running dev server.

```sh
sveltenative devices
```

Options:

- `--port <port>`: Uses the dev server on this port instead of the one recorded in `.sveltenative/dev.json`.

## sveltenative drive

Runs one driver operation on a connected device and prints the result.

```sh
sveltenative drive <op> [args...]
```

Options:

- `--on <device>`: Picks one device by its simulator name or UDID, or by its emulator AVD name or `adb` serial. `dev` launches the dev app on that device, while `drive` and `verify` run against it. Repeat it in `dev` to pick one device per platform, or in `verify` to check several. `drive` and `verify` also accept a platform (`ios`, `android`, `web`, or `headless`) in place of a device.
- `--out <file>`: Writes the screenshot to this file, which defaults to `screenshot.png`.
- `--port <port>`: Uses the dev server on this port instead of the one recorded in `.sveltenative/dev.json`.

## sveltenative build

Builds a release app from the app in the current directory, with its code compiled to Hermes bytecode: an `.app` or `.ipa` in `dist/ios`, or an `.apk` and an `.aab` in `dist/android`.

```sh
sveltenative build <ios|android>
```

Options:

- `--simulator`: Builds for the iOS simulator instead of a device.
- `--team <id>`: Signs the iOS build with this Apple development team and exports an `.ipa` for App Store Connect. Without it, a device build is an unsigned `.app`.
- `--driver`: Includes the driver so that `sveltenative drive` can test the release app. While `sveltenative dev` runs, launch the app with `-sveltenativeServer <url>` on iOS or `--es sveltenativeServer <url>` on Android.

## sveltenative create

Creates a new app in the directory, which must be empty or missing. `pnpm create sveltenative` runs the same command.

```sh
sveltenative create <directory>
```

Options:

- `--kit`: Creates a SvelteKit app instead of a plain Svelte app.
- `--tailwind`: Adds Tailwind CSS.
- `--ui`: Adds `@sveltenative/ui`, which draws Bits UI components with native controls.

## sveltenative verify

Checks every connected device in light mode, dark mode, and at the largest text size, and exits with an error if it finds problems.

```sh
sveltenative verify
```

Options:

- `--on <device>`: Picks one device by its simulator name or UDID, or by its emulator AVD name or `adb` serial. `dev` launches the dev app on that device, while `drive` and `verify` run against it. Repeat it in `dev` to pick one device per platform, or in `verify` to check several. `drive` and `verify` also accept a platform (`ios`, `android`, `web`, or `headless`) in place of a device.
- `--port <port>`: Uses the dev server on this port instead of the one recorded in `.sveltenative/dev.json`.

<!-- end generated -->
