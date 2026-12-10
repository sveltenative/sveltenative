---
title: Known differences
---

Within the supported subset of HTML and CSS, Chromium's behavior is the spec, and anything a native app does differently is a bug. These are the differences you can run into today, grouped by area, with a workaround where there is one. The [CSS properties](css-properties) and [HTML elements](html-elements) references list what's outside the subset, and the [compiler warnings](compiler-warnings) flag most of it at build time.

## Layout

- on iOS and Android, `z-index` can't lift an element above content outside a parent that clips or scrolls but isn't a stacking context, although taps already reach it (give that parent a `z-index` of its own)
- 3D planes that intersect aren't split, so where they cross, one plane covers the other

## Inline SVG

- the HTML inside a `<foreignObject>` draws above every other shape in its `<svg>`, regardless of document order
- the HTML inside a `<foreignObject>` ignores the `opacity`, `clip-path`, and `mask` of its SVG ancestors, and isn't drawn inside a masked or filtered group or a `<pattern>`
- `<image>` or `<text>` isn't drawn when it sits inside a masked group, a filtered group, or a `<pattern>`
- `<text>` takes only solid colors for `fill` and `stroke`, and ignores `textLength`, `lengthAdjust`, and vertical writing modes
- `clip-path` and `mask` apply only to SVG children; HTML elements ignore them

## Animations

- animations run on the main thread with your JavaScript, which means a long task can stall them (break heavy work into smaller pieces). On iOS, `transform` and `opacity` animations keep running through a long task, except on an element with a `filter` or a `backdrop-filter` (and in a few rarer cases)

## DOM and web APIs

These are the differences you're most likely to hit (the [web APIs](web-apis) guide covers the DOM facade in detail):

- a selection over text that isn't editable exists only in JavaScript, so nothing on screen highlights it and the user can't select that text with a touch
- `XMLHttpRequest` doesn't support synchronous requests
- there are no shadow DOM or custom elements
- `<canvas>`, `<video>`, and `<audio>` have a few gaps, which the [canvas and media](canvas-and-media) guide lists
- an iframe's `contentDocument` is always `null`, even for a same-origin `srcdoc` frame. A frame's cookies are separate from the ones `fetch` uses
- `document.styleSheets` doesn't exist, so a script that counts or reads the page's style sheets fails
