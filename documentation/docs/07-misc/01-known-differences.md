---
title: Known differences
---

Within the supported subset of HTML and CSS, Chromium's behavior is the spec, and anything a native app does differently is a bug. These are the differences you can run into today, grouped by area, with a workaround where there is one. The [CSS properties](css-properties) and [HTML elements](html-elements) references list what's outside the subset, and the [compiler warnings](compiler-warnings) flag most of it at build time.

## Layout

- `z-index` only reorders siblings inside the same parent, which means it can't lift an element above content outside a parent that isn't a stacking context (give that parent a `z-index` of its own)
- `container-type: size` and `inline-size` don't apply size containment, which means a container's size can still depend on its content (give the container a definite size)
- 3D transforms are flattened to 2D, with `perspective()` dropped as well
- a horizontal scroller with `direction: rtl` keeps its scroll origin on the left, so `scrollLeft` starts at 0 and never goes negative. Content that overflows to the left can't be scrolled into view
- a relatively positioned inline element ignores a percentage `top` or `bottom`, and an absolutely positioned box inside a relatively positioned inline box uses the wrong containing block
- a `<textarea>` with no width takes its width from `cols` times the average character width, while Chromium makes it 271px
- tables ignore `visibility: collapse`, `empty-cells`, `position: relative` on cells and rows, and percentage heights inside cells
- an absolutely positioned child of a table, row group, or row lands in an anonymous cell instead of leaving the flow
- the hosts paint a table's background and border behind its caption too, and draw borders on rows and row groups in the separated border model, where Chromium draws none
- collapsed table borders draw as two half-width borders in the winning edge's color, which means double, dotted, and dashed collapsed borders look different from Chromium

## Inline SVG

- the HTML inside a `<foreignObject>` draws above every other shape in its `<svg>`, regardless of document order
- the HTML inside a `<foreignObject>` ignores the `opacity`, `clip-path`, and `mask` of its SVG ancestors, and isn't drawn inside a masked or filtered group or a `<pattern>`
- `<image>` or `<text>` isn't drawn when it sits inside a masked group, a filtered group, or a `<pattern>`
- `<text>` takes only solid colors for `fill` and `stroke`, and ignores `textLength`, `lengthAdjust`, and vertical writing modes
- `clip-path` and `mask` apply only to SVG children; HTML elements ignore them

## Text and fonts

- text decorations still reach into inline-blocks and out-of-flow descendants, where Chromium stops them
- on Android, a web font's character coverage comes from its `cmap` only for format 4 and 12 tables, and for other fonts, every character in the `unicode-range` counts as covered
- an element with no `font-family` draws `system-ui`, and buttons inherit `font-family` from their parent instead of getting Chromium's `Arial`

## Animations

- `ScrollTimeline` and `ViewTimeline` can't be constructed from JavaScript, and a scroll-driven animation reports its `currentTime` as a number of percent, not as a `CSSUnitValue`
- animations run on the main thread with your JavaScript, which means a long task can stall them (break heavy work into smaller pieces)

## DOM and web APIs

These are the differences you're most likely to hit (the [web APIs](web-apis) guide covers the DOM facade in detail):

- when a FormatJS polyfill stands in for an `Intl` API, its default locale is the first of the device's preferred languages that you bundled, or `en` (if you need a specific one, pass a locale every time you format)
- a selection over text that isn't editable exists only in JavaScript, so nothing on screen highlights it and the user can't select that text with a touch
- a selection the user makes in a text field reports its `selectionDirection` as `"none"`
- `XMLHttpRequest` doesn't support synchronous requests
- IndexedDB keeps each open database in memory and loads all of it on the first `open()` after the app starts, which makes it a poor fit for data that doesn't fit comfortably in RAM
- there are no shadow DOM or custom elements
- `<canvas>`, `<video>`, and `<audio>` have a few gaps, which the [canvas and media](canvas-and-media) guide lists
- an iframe's `contentDocument` is always `null`, even for a same-origin `srcdoc` frame. A frame's cookies are separate from the ones `fetch` uses
- `document.styleSheets` doesn't exist, so a script that counts or reads the page's style sheets fails
