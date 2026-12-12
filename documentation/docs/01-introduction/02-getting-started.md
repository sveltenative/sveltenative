---
title: Getting started
---

The quickest way to start is `pnpm create nativium`, which scaffolds a new app with TypeScript, Vite, and the `nativium` command line:

```sh
pnpm create nativium my-app
cd my-app
pnpm install
pnpm dev
```

`pnpm dev` starts the Vite dev server. Open the address it prints in a browser to see the web version of the app, which is an ordinary web app.

## Running on a device

To see the same app on iOS, boot a simulator and run...

```sh
pnpm dev:ios
```

...and for Android, start an emulator and run:

```sh
pnpm dev:android
```

Each command starts the dev server and opens your app in the Nativium _dev app_ on that device, which loads your code from the server. The first time you run a command, and again after you update Nativium, it builds the dev app from the native hosts that come with `nativium` and installs it, which takes about a minute. To run the app on both platforms from one server, use `pnpm nativium dev ios android`. Saving a component updates every connected device and keeps its state where hot module replacement allows. [Devices and simulators](devices-and-simulators) covers how to pick a device and the other kinds of device.

You'll need:

- Node.js 26 or later
- for iOS (on a Mac), Xcode 26 or later with an iOS 26 or later simulator, and [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`)
- for Android, the Android SDK with an emulator on Android 9 (API level 28) or later, and JDK 21. Because Gradle finds JDK 21 on its own, `JAVA_HOME` can point to another version

Android and web development work on macOS or Windows. iOS needs a Mac, because the dev app and release builds use Xcode.

You don't need Rust or the Android NDK, since the hosts come prebuilt.

## Options

`pnpm create nativium` takes three options, which you can combine:

```sh
pnpm create nativium my-app --template sveltekit --tailwind --ui
```

- `--template` picks the framework: `svelte` (the default), `sveltekit` for a [SvelteKit](sveltekit-on-native) app, or `preact` (see [other frameworks](other-frameworks))
- `--tailwind` adds Tailwind CSS (see [styling](styling))
- `--ui` adds `@nativium/ui`, which draws [Bits UI components](bits-ui) with native controls in a Svelte or SvelteKit app

[Project structure](project-structure) walks through the files it creates.

## Editing the app

The app starts in `src/App.svelte` (or `src/routes/+page.svelte` in a SvelteKit app). It's a Svelte component like any other, written with HTML elements and styled with CSS:

```svelte
<!--- file: src/App.svelte --->
<script lang="ts">
  let count = $state(0);
</script>

<button onclick={() => count++}>Count: {count}</button>

<style>
  button {
    padding: 12px 20px;
    border-radius: 12px;
    background: #ff3e00;
    color: white;
  }
</style>
```

On iOS and Android, that `<button>` is a native view, laid out and styled by the same rules Chromium follows. Most of what you know about the web carries over. The [core concepts](tiers-of-ui) explain the rest. [Known differences](known-differences) lists the places where native still behaves differently.

When the app is ready to ship, [building for release](building-for-release) turns it into an `.app`, `.ipa`, `.apk`, or `.aab`.
