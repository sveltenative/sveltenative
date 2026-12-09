---
title: Compiler warnings
---

The Vite plugin warns when a component uses something that works on the web but not on iOS and Android, so that you find the difference while you build rather than on a device. A warning never stops the build; it's about behavior that the web build keeps.

### Unsupported CSS

The plugin checks every declaration in a component's `<style>` block, and the static text of its `style` attributes, against the [supported properties](css-properties). Custom properties and declarations that use `var()` don't warn, since their values aren't known until the cascade runs.

<!-- generated: warning-unsupported-css -->

```
{declaration} is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.
```

Declarations inside these at-rules never warn:

`@font-face`, `@property`, `@counter-style`, `@page`

<!-- end generated -->

### No effect on native platforms

Only part of what `<svelte:window>`, `<svelte:document>`, `<svelte:body>`, and `<svelte:head>` offer carries over, since they reach into a browser document that a native app doesn't have.

<!-- generated: warning-no-native-effect -->

```
{feature} has no effect on native platforms
```

On `<svelte:window>`, `<svelte:document>`, and `<svelte:body>`, these work, and every other attribute warns:

- event attributes such as `onresize` and `onkeydown`
- `bind:innerWidth`
- `bind:innerHeight`
- `bind:outerWidth`
- `bind:outerHeight`
- `bind:devicePixelRatio`
- `bind:scrollX`
- `bind:scrollY`
- `bind:online`
- `bind:activeElement`
- `bind:visibilityState`

Inside `<svelte:head>`, `<title>` sets `document.title`, and these elements are ignored without a warning:

`<meta>`, `<link>`

Every other element, and `{@html}`, warns.

<!-- end generated -->
