---
title: At-rules and queries
---

On a device, media queries respond to the device itself: `width` and `height` track the viewport in points on iOS and dp on Android, `prefers-color-scheme` follows the system appearance, and `prefers-reduced-motion` follows the system setting. When any of these change, for example when the device rotates, the core restyles the matching rules.

The core skips any at-rule it doesn't apply, along with everything inside it, so those rules take effect only in the web build.

@include .generated/css-at-rules.md
