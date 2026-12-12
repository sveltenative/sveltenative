---
title: Overview
---

Nativium runs apps written with HTML elements, CSS, and TypeScript...

```svelte src=./examples/Counter.svelte run twoslash

```

...as native iOS and Android apps, and as a web app, from one codebase.

The example is a Svelte component, but Nativium doesn't depend on Svelte: it gives your app a `document` and a `window`, which is all that a framework needs to render. These docs use Svelte in their examples, through the `@nativium/svelte` integration.

On iOS and Android, that `<button>` is a UIKit view or an Android view, which the core lays out by the same rules Chromium uses, with the text drawn by the platform's own engine. On the web, it's an ordinary `<button>`.

> [!NOTE]
> Nativium is in early development and not ready for use. It runs on iOS 26 and later, and on Android 9 (API level 28) and later.

## What to expect

A few principles shape how Nativium behaves:

- HTML and CSS are the vocabulary: templates use standard elements, styled with `class`, `style`, and `<style>`, and Tailwind works because it's just CSS. There are no style props and no native-named elements
- the browser is the spec: within the supported subset of HTML and CSS, Chromium's engine is correct. Any native difference is a bug. Layout, CSS, painting, the DOM, and events match Chromium on a phone. Editing, text selection, form controls, and the keyboard behave as in each platform's own browser (Chrome on Android, Safari on iOS)
- a CSS declaration the native app can't apply is a [compiler warning](compiler-warnings) rather than a silent difference
- text input, gestures, scrolling, and cancelable events never wait on an asynchronous round trip
- nothing works on only one of iOS, Android, and the web, because they move together

Most of your UI is plain HTML elements. For the controls that people expect to look native (sheets, dialogs, popovers, and menus), `@nativium/ui` presents the platform's own versions with the same API as [Bits UI](https://bits-ui.com), and renders Bits UI itself on the web.

## How it works

### The document

On a device, your app runs against a `document` and a `window`, just as it would in a browser. Svelte doesn't need a renderer of its own for this, so a device runs the same kind of compiled output that a browser does. To set up a Vite project, add the `svelte` plugin to compile your components and the `nativium` plugin to build the native app next to the web app...

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [svelte(), nativium()] });
```

...and you mount your root component the way any Svelte app does:

```ts
/// file: src/main.ts
import { mount } from "svelte";
import App from "./App.svelte";

mount(App, { target: document.body });
```

On a device, the DOM is a light tree in JavaScript, which your code and Svelte read without leaving the engine. It writes every change into a binary buffer and hands the buffer to the core at the end of each update, synchronously.

### Hermes

Your app's JavaScript runs on Hermes V1 on both platforms, on the UI thread, which is the same arrangement as a browser's main thread. That's why your event handler can update a view in the same frame as the touch that triggered it.

Because Hermes doesn't support every modern feature, the build lowers syntax to ES2024 and adds the missing pieces it can, but dynamic `import()` doesn't work on a device.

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
