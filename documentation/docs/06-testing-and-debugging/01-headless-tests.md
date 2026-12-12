---
title: Headless tests
---

The _headless host_ runs your components against the real Rust core inside Node, with no simulator, emulator, or browser. A test mounts a component, taps and types into it, and then asks the core what a device would show (the text, the layout boxes, the computed styles, and the accessibility tree).

```ts
/// file: src/App.test.ts
import { render } from "@nativium/svelte/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

it("counts taps", async () => {
  const app = render(App);
  const button = app.byText("Count: 0");

  app.tap(button);
  app.tap(button);
  expect(app.text(button)).toBe("Count: 2");

  await app.destroy();
});
```

Each render takes milliseconds, because the component is compiled once and mounted in the same process as the test.

## Setting up Vitest

Add Vitest to your app:

```sh
pnpm add -D vitest
```

Vitest reads your `vite.config.ts`. The plugins in that file already handle what a test run needs: they compile your components for the headless host and resolve packages the way the native build does. You can run your tests with `pnpm vitest` without a separate config.

Bits UI and the libraries it uses read `window` when they load, which Node doesn't have. If your tests render Bits UI components, install the harness's `window` in a setup file, so that it exists before any component loads:

```ts
/// file: src/test-setup.ts
import { installWindow } from "@nativium/svelte/headless";

installWindow();
```

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({ app: { name: "my-app", id: "com.example.myapp" } }),
  ],
  test: { setupFiles: ["src/test-setup.ts"] },
});
```

## Finding and driving elements

`render` returns a harness. You find an element with `find` (which takes a predicate), `byText` (the trimmed text of the element), or `byTag`, and `elements()` iterates over all of them. Then you drive them the way a user would:

- `tap(element)` fires the whole tap sequence, from `pointerdown` to `click`
- `longPress(element)` opens the element's context menu
- `type(element, text)` types into a text field, where `\n` presses the return key
- `compose(element, text, marked)` composes text in a text field the way a Japanese, Chinese, or Korean keyboard does, where each `marked` string replaces the marked text in turn, and then `text` commits the composition
- `press(element, key)` fires a key's `keydown` and `keyup`
- `drag(element, points)` moves a touch along a path
- `scroll(element, x, y)` scrolls a container
- `release(element, x, y, dx, dy)` ends a drag at `x` and `y`, flings it as far as `dx` and `dy` (both optional; they set the distance the fling travels), and settles where a device would snap
- `tapAt(x, y)` hit-tests a point through the core and taps whatever is there
- `dragAt(path)` moves a touch along a path of points, starting on whatever the core hit-tests at the first point (a resize grip included)
- `tab()` and `blur()` move focus

Every one of these settles before it returns: Svelte flushes its updates, the DOM hands its changes to the core, and the harness loads images and runs animation frames until nothing is left to do. You can assert right away.

## Asking the core

Because the core answers these, they're the same values a device would use:

- `text(element)` returns the element's text
- `rect(element)` returns its border box, and `textRects(element)` one box per line of its text
- `style(element, property)` returns a computed value, serialized as `getComputedStyle` would
- `focused()` returns the focused element
- `a11y()` returns the accessibility tree, and `focusOrder()` the order that Tab follows
- `surfaces()` lists the native sheets, dialogs, popovers, and menus that `@nativium/ui` has presented. `dismiss()` and `select(title)` act on the topmost one

```ts
it("keeps the toolbar on one line", async () => {
  const app = render(App);
  const toolbar = app.byTag("nav");
  expect(app.style(toolbar, "display")).toBe("flex");
  expect(app.rect(toolbar).height).toBe(44);
  await app.destroy();
});
```

## Text metrics

Every platform measures text with its own engine, so a headless test can't match a device's text widths. Instead, the headless host uses Ahem-style metrics: every character is a square exactly as wide as the font size (whatever the `font-family`), with an ascent of 0.8 em and a descent of 0.2 em. Text in a 16px font is 16px per character: "Buy milk" is 128px wide and 16px tall.

Layout assertions come out exact and the same on every machine, but a test can't tell you whether a label fits on a device. For that, use [`nativium verify`](verifying-an-app), which flags elements that overflow the screen.

## Options

`render` takes a second argument:

```ts
const app = render(App, {
  viewport: { width: 820, height: 1180, fontScale: 2, dark: true },
  localStorage: new Map([["todos", "[]"]]),
  images: (src) => (src.includes("avatar") ? [80, 80] : [600, 400]),
});
```

- `url` is the address of the page the app starts on (`about:blank` by default), which `location` reports and relative URLs resolve against
- `viewport` sets the size in `px` (390 by 844 by default), and optionally the text size (`fontScale`), dark mode, reduced motion, and the safe-area insets
- `profile` picks the phone browser that platform-shaped behavior follows (editing, selection, form controls such as date inputs, and the keyboard): `"android"`, the default, for Chrome on Android, or `"ios"` for Safari on iOS
- `localStorage` is the storage behind `localStorage`, which lets you start a test with saved data and read what the app wrote
- `data` is the storage behind IndexedDB and Cache Storage. When you pass the same [`HeadlessData`](nativium-core-headless#headlessdata) to a second `render`, the app relaunches with its data.
- `images` gives each `src` a natural size (or `null` for an image that fails to load), since nothing is downloaded
- `modules` and `views` hold stubs for [custom native code](custom-native-code#testing), which replace the web implementations that the harness runs otherwise

You can change the viewport or the user's preferences in the middle of a test by calling `prefer` with the fields to change, such as `app.prefer({ dark: true })`. The app gets the same events a device would send. To switch browsers, set `app.profile = "ios"`.

Because `fetch` is Node's own, stub it in tests that load data (`vi.stubGlobal("fetch", ...)`, for example). Animations and transitions run on the harness's clock, which `advance(ms)` moves forward a frame at a time, rather than on wall time.

## Limits

Because the harness renders one app at a time and shares one core across renders, call `destroy()` at the end of each test. Text never matches a device's, as above. Because nothing is drawn, there are no screenshots, and the platform's own views and screen readers aren't involved. To test those, run the app on a device and [drive it](driving-a-device).

Nativium's own tests use the same harness. Each app in the repo has its tests next to its components. The [Chromium oracle](chromium-oracle) uses the harness to compare the core's layout with Chromium's.

## Without Svelte

`render` comes from the Svelte integration. To test an app that doesn't use Svelte, call `launch` from `@nativium/core/headless` with a function that starts the app. The function receives `document.body`, and it can return a function that stops the app:

```ts
/// file: src/app.test.ts
import { launch } from "@nativium/core/headless";
import { expect, it } from "vitest";
import { start } from "./app.ts";

it("counts taps", async () => {
  const app = launch((body) => start(body));
  app.tap(app.byTag("button"));
  expect(app.text(app.byTag("button"))).toBe("Count: 1");
  await app.destroy();
});
```
