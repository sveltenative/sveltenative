---
title: Compiler warnings
---

The Vite plugin warns when a component uses something that works on the web but not on iOS and Android, so that you find the difference while you build rather than on a device. A warning never stops the build; it's about behavior that the web build keeps.

### Unsupported CSS

The plugin checks every declaration in a component's `<style>` block, and the static text of its `style` attributes, against the [supported properties](css-properties). Custom properties and declarations that use `var()` don't warn, since their values aren't known until the cascade runs.

@include .generated/warning-unsupported-css.md

### No effect on native platforms

Only part of what `<svelte:window>`, `<svelte:document>`, `<svelte:body>`, and `<svelte:head>` offer carries over, since they reach into a browser document that a native app doesn't have.

@include .generated/warning-no-native-effect.md
