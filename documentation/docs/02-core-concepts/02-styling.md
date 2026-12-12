---
title: Styling
---

You style a Nativium component the way you style any Svelte component, with `class`, `style`, and `<style>`:

```svelte
<!--- file: TodoItem.svelte --->
<script lang="ts">
  let { text, done, color }: { text: string; done: boolean; color: string } =
    $props();
</script>

<li class={{ done }} style="border-color: {color}">{text}</li>

<style>
  li {
    padding: 12px 16px;
    border-left: 4px solid;
    list-style: none;
  }

  .done {
    color: gray;
    text-decoration: line-through;
  }
</style>
```

There are no style props and no native-named elements. On the web this is an ordinary component; on a device, the same CSS goes to the core, which applies it the way Chromium would.

## How styles reach the core

Svelte scopes the `<style>` block of a component as usual. In the native build, the Vite plugin runs the compiled CSS through Lightning CSS (which flattens nesting and rewrites range syntax in media queries) and hands the result to the core as a stylesheet. A `.css` file that you import from JavaScript takes the same path. During development, hot module replacement swaps the stylesheet in place.

The core, which is written in Rust, owns the styles from there. It parses each stylesheet, matches selectors with the same engine and specificity rules as a browser, and runs the cascade: the user-agent stylesheet before yours, `!important`, `@layer` order, specificity, and source order, with a `style` attribute winning over rules. It then computes each element's style, including inheritance and `var()`, and lays the tree out.

Because the core keeps the computed styles, `getComputedStyle` reads them straight from it and serializes them as Chrome does. When an element's classes or attributes change, the core restyles only the elements that the change can reach.

## The user-agent stylesheet

The core applies Chromium's user-agent stylesheet, so markup you haven't styled looks as it would in Chrome: an `<h1>` is bold and twice the body size, a `<ul>` has bullets and an indent, `a[href]` is underlined, and a `<button>` is an inline block. If you reset these on the web (with Tailwind's preflight, for example), the same reset works on a device.

[Known differences](known-differences) lists the handful of rules that still differ from Chromium.

## Dark mode

`prefers-color-scheme` follows the system appearance, and the core supports `color-scheme`, `light-dark()`, and the dark system colors:

```css
:root {
  color-scheme: light dark;
  --surface: light-dark(white, #111);
}
```

As in Chromium, form controls and the root background stay light until the page opts into dark with `color-scheme`.

## Tailwind

Tailwind works on a device because it's just CSS. The core applies the stylesheet that Tailwind generates, just as it applies any other. Add its Vite plugin before the others...

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [tailwindcss(), svelte(), nativium()] });
```

...import Tailwind in a stylesheet (`src/app.css` here):

```css
@import "tailwindcss";
```

...and import that stylesheet from your entry:

```ts
/// file: src/main.ts
import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

mount(App, { target: document.body });
```

Utilities, theme variables, `dark:`, responsive variants, and arbitrary values all reach the core as plain CSS. That includes values like `pt-[calc(env(safe-area-inset-top)+1rem)]`, which [safe areas](units-and-safe-areas#safe-areas) explains.

## Scroll snap

`scroll-snap-type`, `scroll-snap-align`, `scroll-snap-stop`, `scroll-padding`, and `scroll-margin` work the same way they do in Chrome. The core picks snap positions with Chromium's own rules, so a scroll container rests at the same position on iOS and Android that it does in Chrome.

When the user lifts their finger, the platform's scroll view asks the core where to stop: a fling goes to the snap position closest to where it would have stopped, and a drag that ends without one settles on the nearest position. `scrollTo`, `scrollBy`, `scrollIntoView`, and the `scrollTop` and `scrollLeft` setters land on snap positions too. When the layout changes, the container stays on the element it snapped to. The container fires `scrollsnapchanging` and `scrollsnapchange` with `snapTargetBlock` and `snapTargetInline`.

## Text decoration and shadows

`text-decoration` and its longhands, `text-underline-offset`, `text-underline-position`, `text-decoration-skip-ink`, `text-shadow`, and `text-emphasis` work the same way they do in Chrome. The core places every line, shadow, and emphasis mark using Chromium's rules, including how it rounds thicknesses and positions to device pixels. Each platform draws them with its own text engine. Underlines break around the descenders of `g` and `p`, and wavy or dotted lines keep the same rhythm they have in Chrome.

## Floats, shapes, and order

`float` and `clear` work the same way they do in Chrome: text and inline content wrap around a floated element. `display: flow-root` contains floats. `shape-outside`, `shape-margin`, and `shape-image-threshold` let text follow a basic shape, a `path()`, a gradient, or the transparent parts of an image, and the core breaks lines around them the way Chromium does. `order` rearranges flex and grid items. `reading-flow` and `reading-order` change the order in which screen readers and the Tab key visit them.

## Line breaking

The core finds line break opportunities the way Chrome does, including its rules for ASCII punctuation, so text wraps at the same places on every platform. `white-space` and its longhands (`white-space-collapse` and `text-wrap-mode`) accept every combination, and `line-break` supports `anywhere`. Because `text-wrap: balance` and `text-wrap: pretty` pick line breaks with Chromium's scoring, a balanced heading or a paragraph that avoids a one-word last line breaks the same way it does in Chrome.

Soft hyphens (`&shy;`) break with a hyphen unless `hyphens` is `none`; `hyphenate-character` changes the hyphen. `hyphens: auto` hyphenates words with the platform's hyphenation dictionaries and honors `hyphenate-limit-chars`. `text-align-last` aligns the last line and any line that ends at a `<br>`. `text-justify` accepts `none`, `inter-word`, and `inter-character`. `text-indent` accepts `hanging` and `each-line`. With `text-autospace: normal`, the core adds an eighth of the font size between Chinese, Japanese, or Korean characters and adjacent Latin letters or digits, and drops that space at the end of a line, as Chrome does. `word-break: auto-phrase` keeps Japanese phrases together on lines of text in an element with `lang="ja"`. It uses the same phrase model as Chrome. If a phrase does not fit on a line, that line falls back to normal line breaking.

## Fonts

Characters the font lacks fall back to a system font, as they do in Chrome. The system font is chosen by script and by content language (taken from the nearest `lang` attribute), so that Han characters take the Japanese, Chinese, or Korean forms that match that language.

`font-variant` and its longhands, `font-kerning`, and `letter-spacing` turn OpenType features on and off the way Chrome does. `font-size-adjust` scales the font by the metric you name. If the font has no small capitals, `font-variant-caps` draws scaled-down capitals instead, unless `font-synthesis-small-caps` is `none`.

## Unsupported CSS

The core supports a large subset of CSS, and you find the gaps while you build, not on a device. When a component uses a declaration the core can't apply, the Vite plugin prints a [compiler warning](compiler-warnings):

```svelte
<style>
  .formula {
    math-style: compact;
  }
</style>
```

```
math-style: compact is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.
```

The build carries on. On the web the declaration stays, but the native app drops it, just as a browser drops a property it doesn't know.

The check also covers selectors, at-rules, media features, and container features, in the `<style>` blocks and static `style` attributes of your own components and in the CSS that your `.css` files compile to (Tailwind's output included). It skips custom properties and values that use `var()`, since those aren't known until the cascade runs, and properties that Chromium doesn't ship. It doesn't look at anything in `node_modules`.

Selectors and at-rules follow the browser's rules for what the core doesn't understand. A rule whose selector the core can't parse is dropped as a whole. An at-rule the core doesn't apply is skipped along with everything inside it.

These references, generated from the core itself, list exactly what the core supports:

- [CSS properties](css-properties)
- [CSS selectors](css-selectors)
- [At-rules and queries](css-at-rules)
- [Compiler warnings](compiler-warnings)
