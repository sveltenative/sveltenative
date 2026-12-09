---
title: Known differences
---

Within the supported subset of HTML and CSS, Chromium's behavior is the spec, and anything a native app does differently is a bug. These are the differences you can run into today, grouped by area, with a workaround where there is one. The [CSS properties](css-properties) and [HTML elements](html-elements) references list what's outside the subset, and the [compiler warnings](compiler-warnings) flag most of it at build time.

## Layout

- a percentage `border-radius` resolves against the shorter side of the box for both axes, so `border-radius: 50%` on a box that isn't square draws a pill rather than an ellipse
- `z-index` only reorders siblings inside the same parent, which means it can't lift an element above content outside a parent that isn't a stacking context (give that parent a `z-index` of its own)
- logical properties like `margin-inline-start`, `padding-inline-end`, and `inset-inline-start` always map to the left or right side, whatever the `direction` (in right-to-left layouts, set the physical side under a `[dir="rtl"]` selector)
- `container-type: size` and `inline-size` don't apply size containment, which means a container's size can still depend on its content (give the container a definite size)
- 3D transforms are flattened to 2D, with `perspective()` dropped as well
- a relatively positioned inline element ignores a percentage `top` or `bottom`, and an absolutely positioned box inside a relatively positioned inline box uses the wrong containing block
- a `<textarea>` with no width takes its width from `cols` times the average character width, while Chromium makes it 271px
- tables ignore `visibility: collapse`, `empty-cells`, `position: relative` on cells and rows, and percentage heights inside cells
- an absolutely positioned child of a table, row group, or row lands in an anonymous cell instead of leaving the flow
- the hosts paint a table's background and border behind its caption too, and draw borders on rows and row groups in the separated border model, where Chromium draws none
- collapsed table borders draw as two half-width borders in the winning edge's color, which means double, dotted, and dashed collapsed borders look different from Chromium

## Drawing

- a `url()` in `background-image` doesn't draw (use an `<img>` with `object-fit`, as the [images](images) guide shows)
- `background-clip: text` doesn't draw
- `background-repeat: space` and `round` behave as `repeat`
- a gradient's interpolation hint becomes a single midpoint stop (add the stops yourself)
- the `xyz`, `a98-rgb`, `prophoto-rgb`, and `rec2020` color spaces convert as if they were sRGB
- `groove`, `ridge`, `inset`, and `outset` outlines draw as `solid`
- iOS doesn't draw the `blur()` filter, and Android 9 through 11 skip `blur()` and `drop-shadow()`
- on iOS, color filters like `grayscale()` and `brightness()` apply to each painted color rather than to the finished element, which leaves images and inline SVG unfiltered and can make blended pixels differ from Chromium
- on Android, a view with an outer `box-shadow` and an `opacity` below 1 fades each child separately rather than as a group, which means overlapping children show through each other while it fades
- Android doesn't draw `:active` styles on form controls, and `:active` ignores controls disabled by a `<fieldset disabled>` ancestor
- the user-agent stylesheet doesn't give `img` Chromium's `overflow: clip`, `button` its `appearance: auto`, or radio inputs their `border-radius: 50%`

## Inline SVG

- masks, filters, patterns, `marker-mid`, `<text>`, `<image>`, `<foreignObject>`, and `<style>` inside an `<svg>` are ignored
- the geometry properties (like `r`, `cx`, and `d`), `clip-path`, `clip-rule`, and `mask` only work as attributes, not in CSS
- SVG children ignore `transform-box` and any percentage in `transform-origin`
- on iOS, gradients with a `reflect` or `repeat` spread method draw as `pad`, and below Android 12, radial gradients ignore their focal point
- an `<svg>` flex item with only a CSS height and a `viewBox` gets the width that matches its ratio, while Chromium gives it 0

## Text and fonts

- text decorations still reach into inline-blocks and out-of-flow descendants, where Chromium stops them
- every `font-display` value behaves as `swap` (see [fonts](fonts))
- `font-variation-settings` isn't supported, which means `wght` is the only axis of a variable font you can set
- on Android, a web font's character coverage comes from its `cmap` only for format 4 and 12 tables, and for other fonts, every character in the `unicode-range` counts as covered
- an element with no `font-family` draws `system-ui`, and buttons inherit `font-family` from their parent instead of getting Chromium's `Arial`

## Computed styles

`getComputedStyle` reports a few values differently from Chromium:

- `min-content`, `max-content`, and `fit-content` sizes come back as `auto` or `none`, `break-spaces` as `pre-wrap`, and `oblique` as `italic`, and the `unsafe` alignment keyword is dropped
- `cursor`, `float`, `text-shadow`, and `text-decoration-thickness` come back as empty strings, as do the `grid` and `list-style` shorthands
- `color-mix()` comes back as `rgb()`. A `url()` in `background-image` comes back as written, rather than resolved against the document
- an image's `width` and `height` attributes don't show up as an `aspect-ratio`, although the core still uses them to size the image before it loads

## Animations

- `@starting-style` is ignored, which means an element's first style never starts a transition (start an entrance with a Svelte transition or `element.animate()`, as the [animations](animations) guide shows)
- custom properties animate discretely, even when `@property` registers a syntax
- `composite: add`, `accumulate`, and `animation-composition` behave as `replace`
- gradient stops in `background-image`, and background position and size lists of different lengths, animate discretely
- scroll-driven animations (`animation-timeline` with scroll and view timelines) aren't supported
- animations run on the main thread with your JavaScript, which means a long task can stall them (break heavy work into smaller pieces)

## DOM and web APIs

These are the differences you're most likely to hit (the [web APIs](web-apis) guide covers the DOM facade in detail):

- `devicePixelRatio` is always `1`
- when a FormatJS polyfill stands in for an `Intl` API, its default locale is the first of the device's preferred languages that you bundled, or `en` (if you need a specific one, pass a locale every time you format)
- there's no `Intl.DurationFormat`
- `MutationObserver` never reports a mutation, `getSelection()` always reports an empty selection, and `setSelectionRange()` does nothing
- `FormData` built from a form leaves out file inputs, and request bodies don't stream
- `reportValidity()` and a submit blocked by an invalid field focus the first invalid field and fire `invalid`, but no message bubble appears (show `validationMessage` in your own markup)
- date and time inputs ignore `min`, `max`, and `step` when they validate
- `sessionStorage` lives in memory, which means a full-page navigation clears it
- there's no `WebSocket`, `EventSource`, `XMLHttpRequest`, Web Workers, IndexedDB, Cache API, shadow DOM, custom elements, `<canvas>` drawing, `<video>`, or `<audio>`
- on Android, a scroll container with `pointer-events: none` still scrolls when you drag it

## SvelteKit

The [SvelteKit on native](sveltekit-on-native) guide covers the release model, which has these limits:

- the first frame of a route that isn't prerendered waits on the network, because the route's server data arrives over `__data.json` before anything renders (prerender the routes that should open offline)
- an installed app never checks its version against the server, which means it keeps calling a server that may have moved on (keep your server routes and `__data.json` backward compatible)
- a POST form submitted without `use:enhance` loses the action's result (use `use:enhance`, as the [form actions](form-actions) guide shows)
- a full-page navigation loses the scroll positions and snapshots that SvelteKit keeps in `sessionStorage`

## Native components

- at the largest text size, an open dialog lays out wider than the screen on both platforms
- a native sheet with no snap points can open taller than its content, which leaves a blank band below it (give the drawer `snapPoints`, as the [dialogs and sheets](dialogs-and-sheets) guide shows)
- on Android, a sheet's grabber and theme are fixed when it opens
- native menus close after every selection, even when an item sets `closeOnSelect={false}` (checkbox and radio items still toggle)
- native menus drop the icons inside menu items (see [menus](menus))

## Accessibility

Compared to Chromium's tree, these are the differences (for how the tree is built, see the [accessibility](accessibility) guide):

- neither platform offers a long press or custom actions to the screen reader
- iOS presents lists flat, without list containers
- an inline `<svg>` is one image, and its children are left out, while Chromium exposes the children that have a title or a role
- `<sub>` and `<sup>` get no role of their own, and `aria-relevant` isn't exposed
- a `::before` or `::after` whose content is only spaces gets an empty accessible name, while Chromium keeps the spaces

## Release builds

- release apps have no icon or launch screen yet (see [building for release](building-for-release))
