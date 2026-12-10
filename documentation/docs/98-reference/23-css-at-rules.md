---
title: At-rules and queries
---

On a device, media queries respond to the device itself: `width` and `height` track the viewport in points on iOS and dp on Android, `prefers-color-scheme` follows the system appearance, and `prefers-reduced-motion` follows the system setting. When any of these change, for example when the device rotates, the core restyles the matching rules.

The core skips any at-rule it doesn't apply, along with everything inside it, so those rules take effect only in the web build.

<!-- generated: css-at-rules -->

## At-rules

The core applies these at-rules:

`@media`, `@container`, `@supports`, `@layer`, `@property`, `@font-face`, `@keyframes`, `@-webkit-keyframes`

The core skips these at-rules and every rule inside them:

`@charset`, `@counter-style`, `@document`, `@font-feature-values`, `@font-palette-values`, `@import`, `@namespace`, `@page`, `@position-try`, `@scope`, `@starting-style`, `@view-transition`

## Media queries

Media queries support these media types and features:

`all`, `screen`, `hover`, `any-hover`, `color`, `pointer`, `any-pointer`, `min-resolution`, `max-resolution`, `resolution`, `-webkit-min-device-pixel-ratio`, `-webkit-max-device-pixel-ratio`, `-webkit-device-pixel-ratio`, `min-width`, `max-width`, `min-height`, `max-height`, `width`, `height`, `orientation`, `prefers-color-scheme`, `prefers-reduced-motion`

## Container queries

Container queries support these size features:

`width`, `inline-size`, `height`, `block-size`, `aspect-ratio`, `orientation`

<!-- end generated -->
