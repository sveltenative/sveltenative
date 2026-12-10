---
title: At-rules and queries
---

On a device, media queries respond to the device itself: `width` and `height` track the viewport in points on iOS and dp on Android, `prefers-color-scheme` follows the system appearance, and `prefers-reduced-motion` follows the system setting. When any of these change, for example when the device rotates, the core restyles the matching rules.

The core skips any at-rule it doesn't apply, along with everything inside it, so those rules take effect only in the web build.

<!-- generated: css-at-rules -->

## At-rules

The core applies these at-rules:

`@-webkit-keyframes`, `@container`, `@font-face`, `@keyframes`, `@layer`, `@media`, `@namespace`, `@property`, `@starting-style`, `@supports`

The core skips these at-rules and every rule inside them:

`@counter-style`, `@font-feature-values`, `@font-palette-values`, `@function`, `@import`, `@position-try`, `@scope`, `@view-transition`

## Media queries

Media queries support these features:

`-webkit-device-pixel-ratio`, `any-hover`, `any-pointer`, `color`, `height`, `hover`, `orientation`, `pointer`, `prefers-color-scheme`, `prefers-reduced-motion`, `resolution`, `width`

Media queries don't support these features:

`aspect-ratio`, `color-gamut`, `color-index`, `device-aspect-ratio`, `device-height`, `device-width`, `display-mode`, `dynamic-range`, `grid`, `horizontal-viewport-segments`, `monochrome`, `overflow-block`, `overflow-inline`, `prefers-contrast`, `prefers-reduced-transparency`, `scan`, `scripting`, `update`, `vertical-viewport-segments`

## Container queries

Container queries support these features:

`aspect-ratio`, `block-size`, `height`, `inline-size`, `orientation`, `width`

Container queries don't support these features:

`scrollable`, `scrolled`, `snapped`, `stuck`

## Left out on purpose

These are left out on purpose, because iOS and Android have no equivalent:

| Feature           | Why                                                                       | On iOS and Android      |
| ----------------- | ------------------------------------------------------------------------- | ----------------------- |
| `@page`           | Applies only to print. iOS and Android apps have no print or paged media. |                         |
| `(forced-colors)` | iOS and Android have no forced-colors mode.                               | It evaluates as `none`. |

<!-- end generated -->
