---
title: Fonts
---

On iOS and Android, the platform's own text engine (Core Text on iOS) draws your text with the same default fonts as Chromium: text with no `font-family` draws in Times, and form controls draw in Arial. To use your own typeface, declare it with `@font-face`, just as you would on the web:

```css
@font-face {
  font-family: Inter;
  src: url("/fonts/Inter.woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
}

:root {
  font-family: Inter, system-ui, sans-serif;
}
```

## Where font files live

The host fetches each face at runtime, the way a browser does, and resolves its URL against the app's page origin. In development, the page origin is the dev server. In a release build, it's the `app.origin` option of the Vite plugin (`https://localhost` by default). The host answers requests to that origin from the files bundled into the app. A font in your public folder therefore loads offline, while a font on another origin (a font CDN, for example) downloads over the network.

We recommend putting fonts in your public folder (`static` in a SvelteKit app) and pointing at them with a root-relative path like `/fonts/Inter.woff2`. That path resolves the same way on the web and on a device, but Vite rewrites a path relative to a component for the web build only.

## Formats

A `src` can list `url()` and `local()` sources, which the host tries in order. It accepts a `url()` source with no `format()` hint, or with one of `woff`, `woff2`, `truetype`, `opentype`, or their `-variations` forms, and skips any other format. Because the core unpacks WOFF and WOFF2 before it hands the font to the platform, WOFF2 is the best choice for download size. A `local()` source matches a font that is already installed on the device, by name.

## Loading and `font-display`

A face downloads when some text first needs it or when you call `document.fonts.load()`. What the text does in the meantime depends on `font-display`, which follows Chromium's timeouts:

| Value           | Invisible for | Swaps in if it loads within |
| --------------- | ------------- | --------------------------- |
| `auto`, `block` | 3 s           | any time                    |
| `swap`          | 0 s           | any time                    |
| `fallback`      | 100 ms        | 3.1 s                       |
| `optional`      | 100 ms        | 100 ms                      |

While the text is invisible, it takes up the space of the next family in the stack. Once that period ends, it draws in that family. If the face arrives in time, the core lays the text out again in the new face. If it arrives later, the text keeps the fallback for as long as the app runs.

If you need to wait for a face (before you measure text, for example), [`document.fonts`](web-apis#documentfonts) has the same statuses and events as in Chromium:

```ts
await document.fonts.load("600 16px Inter");
```

## Matching faces

The hosts pick a face from a family by `font-weight` and `font-style`, following the CSS font matching rules. Because matching works this way, you can declare several static files for one family:

```css
@font-face {
  font-family: Lora;
  src: url("/fonts/Lora-Regular.woff2") format("woff2");
  font-weight: 400;
}

@font-face {
  font-family: Lora;
  src: url("/fonts/Lora-Italic.woff2") format("woff2");
  font-weight: 400;
  font-style: italic;
}
```

`unicode-range` limits a face to the characters it lists. Any character that a face doesn't cover falls back to the next family in the stack, one character at a time.

On Android, a face's coverage comes from its `cmap` table only when that table is in one of the common formats (4 and 12). For any other font, every character in its `unicode-range` counts as covered.

## Variable fonts

For a variable font, declare its ranges in `font-weight` and `font-stretch` (`100 900` for the weight in the first example). The hosts set the font's `wght` axis from each element's `font-weight` and its `wdth` axis from `font-stretch`. They clamp each value to the face's range, so one file covers every weight and width. When a family has several faces, `font-stretch` picks between them the way Chromium does, before style and weight.

`font-variation-settings` sets any other axis, and it wins over `font-weight` and `font-stretch` for the axes it names:

```css
h1 {
  font-variation-settings:
    "GRAD" 150,
    "opsz" 48;
}
```

With `font-optical-sizing: auto`, the `opsz` axis follows the font size, while `none` leaves it at the font's default. Because the settings and the stretch inherit and animate like any other property, a transition on `font-variation-settings` between two lists with the same axes moves each axis smoothly.

## System fonts

Each generic family uses the platform's own font, which follows Safari on iOS and Chrome on Android:

- `sans-serif` draws Helvetica on iOS and Roboto on Android
- `system-ui`, `-apple-system`, `BlinkMacSystemFont`, and `ui-sans-serif` draw San Francisco on iOS and Roboto on Android
- `serif` and `Times` draw Times New Roman on iOS and Noto Serif on Android
- `ui-serif` draws New York on iOS and Noto Serif on Android
- `monospace` draws Courier on iOS and the system monospace font on Android
- `ui-monospace` draws SF Mono on iOS and the system monospace font on Android
- `cursive` and `fantasy` draw Snell Roundhand and Papyrus on iOS
- `ui-rounded` draws SF Pro Rounded on iOS and falls through to the next family on Android

Any other name matches a font family that the device has installed. As in Chromium, an element with no `font-family` draws in Times (which is also what `getComputedStyle` reports), and so does text whose families are all missing from the device. Buttons, inputs, and selects get Chromium's `13.3333px Arial` from the user-agent stylesheet, and text areas get `13.3333px monospace`. If you want the system font everywhere, set `font-family: system-ui` on `:root`.

Font sizes in `rem` follow the system text size (see [units and safe areas](units-and-safe-areas)).

## Fonts in headless tests

The headless host measures text with Ahem-style test metrics rather than real fonts, so that layouts match the [Chromium oracle](chromium-oracle) exactly. It still downloads each `@font-face` source and checks that it's a font file, which means `document.fonts` reports `loaded` or `error` as it would on a device. The face itself never changes the layout.
