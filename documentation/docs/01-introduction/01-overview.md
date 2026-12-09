---
title: Overview
---

Svelte Native compiles Svelte components, written with HTML elements, CSS, and TypeScript...

```svelte
<!--- file: App.svelte --->
<script lang="ts">
  let count = $state(0);
</script>

<button onclick={() => count++}>
  clicks: {count}
</button>

<style>
  button {
    padding: 12px 20px;
    border-radius: 12px;
    font-size: 24px;
  }
</style>
```

...into native iOS and Android apps, and into a web app, from one codebase.

On iOS and Android, that `<button>` is a UIKit view or an Android view, which the core lays out by the same rules Chromium uses, with the text drawn by the platform's own engine. On the web, it's an ordinary `<button>`.

> [!NOTE] Svelte Native is in early development and not ready for use. It runs on iOS 26 and later, and on Android 9 (API level 28) and later.

## What to expect

A few principles shape how Svelte Native behaves:

- HTML and CSS are the vocabulary: templates use standard elements, styled with `class`, `style`, and `<style>`, and Tailwind works because it's just CSS. There are no style props and no native-named elements
- the browser is the spec: within the supported subset of HTML and CSS, Chromium's behavior is correct, and a native difference is a bug. Form controls behave as they do in mobile Safari and Chrome
- a CSS declaration the native app can't apply is a [compiler warning](compiler-warnings) rather than a silent difference
- text input, gestures, scrolling, and cancelable events never wait on an asynchronous round trip
- nothing works on only one of iOS, Android, and the web, because they move together

Most of your UI is plain HTML elements. For the controls that people expect to look native (sheets, dialogs, popovers, and menus), `@sveltenative/ui` presents the platform's own versions with the same API as [Bits UI](https://bits-ui.com), and renders Bits UI itself on the web.

## How it works

### The renderer

Svelte's experimental [custom renderer](https://svelte.dev/docs/svelte/custom-renderers) lets compiled components target something other than the DOM. You add Svelte Native to a Vite project with its plugin, which compiles each of your components twice, once for the web and once for the native renderer...

```ts
/// file: vite.config.ts
import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: sveltenative() });
```

...and you mount your root component with `start`, which renders to the DOM in the web build and to the native renderer on a device:

```ts
/// file: src/main.ts
import { start } from "@sveltenative/core";
import App from "./App.svelte";

start(App);
```

On a device, the renderer keeps a light copy of the element tree in JavaScript, which Svelte reads as it walks the tree. It writes every change into a binary buffer and hands it to the core at the end of each update, synchronously.

Where the custom renderer still has gaps (`bind:` on elements, transitions, and `{@html}`, for example), the plugin rewrites that part of a component before Svelte compiles it, so you write those features the usual way.

### Hermes

Your app's JavaScript runs on Hermes V1 on both platforms, on the UI thread, which is the same arrangement as a browser's main thread. That's why your event handler can update a view in the same frame as the touch that triggered it.

Because Hermes doesn't support every modern feature, the build lowers syntax to ES2017 and adds the missing pieces it can, but dynamic `import()` doesn't work on a device.

### The core

A Rust core owns the element tree. It parses stylesheets, matches selectors, computes the cascade, and lays the tree out: Taffy handles block, flex, and grid layout. The core handles inline text (line breaking and bidirectional text), tables, and the rest itself.

Because the core rounds lengths to 1/64 of a pixel, the way Chromium does, your layout lands on the same positions as in Chrome. It also runs CSS transitions and animations. A `px` is a point on iOS and a dp on Android. `rem` follows the system text size.

### Native views and text

Each platform draws the laid-out tree with its own views: UIKit on iOS and Android Views on Android. The platform's text engine measures and draws the text (Core Text on iOS). Images load through Nuke on iOS and Coil on Android.

Text fields are real `UITextField`, `UITextView`, and `EditText` controls, which is why the keyboard, selection, and autofill behave as your users expect.

## Further reading

- [HTML elements](html-elements)
- [CSS properties](css-properties)
- [Compiler warnings](compiler-warnings)
- [Command line interface](cli)
