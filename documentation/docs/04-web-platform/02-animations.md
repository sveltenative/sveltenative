---
title: Animations
---

CSS transitions, CSS animations, Web Animations, and Svelte's `transition:`, `in:`, `out:`, and `animate:` directives all work on iOS and Android, and you write them the same way as on the web. Because the core runs every one of them on a device, most motion needs no JavaScript while it plays.

```svelte src=./examples/SaveButton.svelte run twoslash

```

## CSS transitions and animations

Transitions and `@keyframes` animations behave as they do in Chromium, with the same timing functions, fill modes, iteration counts, and events (`transitionrun`, `transitionstart`, `transitionend`, and `transitioncancel`, and their `animation` counterparts):

```svelte
<div class="spinner"></div>

<style>
  .spinner {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }
</style>
```

As on the web, Svelte scopes the `@keyframes` name to the component. Each running animation shows up in `element.getAnimations()` and `document.getAnimations()` as a `CSSAnimation` or `CSSTransition`, which you can pause, seek, or cancel.

An element's first style can also start a transition. Rules inside `@starting-style` set the style it transitions from, either when it first renders or when it leaves `display: none`. A custom property registered with `@property` animates smoothly if its syntax is `<length>`, `<color>`, `<number>`, or `<angle>`. Every property that reads it through `var()` follows:

```svelte
<div class="toast">Saved</div>

<style>
  @property --lift {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  .toast {
    translate: 0 var(--lift);
    transition:
      opacity 200ms,
      --lift 200ms ease-out;
  }

  @starting-style {
    .toast {
      opacity: 0;
      --lift: 12px;
    }
  }
</style>
```

An unregistered custom property flips halfway through, as it does in Chromium.

## Web Animations

`element.animate()` returns an `Animation` with the usual controls (`play`, `pause`, `reverse`, `finish`, `cancel`, `currentTime`, `playbackRate`, and the `ready` and `finished` promises). An attachment is a good place to start one:

```svelte
<script lang="ts">
  function rise(element: HTMLElement) {
    const animation = element.animate(
      [
        { transform: "translateY(40px)", opacity: 0 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      { duration: 300, easing: "ease-out" },
    );
    return () => animation.cancel();
  }
</script>

<section {@attach rise}>...</section>
```

## Scroll-driven animations

An animation with `animation-timeline` follows a scroll position instead of the clock. `scroll()` tracks how far the nearest scroll container has scrolled, and `view()` tracks the element as it crosses that container's scrollport. `animation-range` limits the animation to part of the timeline (such as `entry`, `exit`, or `cover 20% contain 80%`), and `scroll-timeline` and `view-timeline` name a timeline that descendants can use:

```svelte
<div class="card">...</div>

<style>
  .card {
    animation: reveal linear both;
    animation-timeline: view();
    animation-range: entry;
  }

  @keyframes reveal {
    from {
      opacity: 0;
      translate: 0 40px;
    }
  }
</style>
```

Whenever the host reports a scroll, the core samples these timelines, so that they stay in step with the scroll view.

`ScrollTimeline` and `ViewTimeline` work from JavaScript as they do in Chromium. Pass one as the `timeline` option of `animate()`, with `rangeStart` and `rangeEnd` if you need them:

```ts
const timeline = new ViewTimeline({ subject: card, inset: "20px auto" });
card.animate(
  { opacity: [0, 1] },
  { timeline, fill: "both", rangeStart: "entry", rangeEnd: "cover 50%" },
);
```

A scroll-driven animation reports `currentTime`, `startTime`, and its computed timing as percentages of its timeline (a `CSSUnitValue`, such as `CSS.percent(25)`). Setting `currentTime` to a plain number throws a `TypeError`, as in Chromium. The app has the `CSS` namespace for this, with `CSS.px()`, `CSS.percent()`, and the other unit functions, plus `CSS.supports()` and `CSS.escape()`. From the CSS Typed OM, the app has only `CSSUnitValue` and its base classes.

## Svelte transitions

The custom renderer that Svelte Native builds on doesn't support transitions yet, so the Vite plugin restores them when it compiles a component. You write `transition:`, `in:`, `out:`, and `animate:` as usual, and Svelte's own transition code runs them:

```svelte
<script lang="ts">
  import { flip } from "svelte/animate";
  import { fade } from "svelte/transition";
</script>

<ul>
  {#each todos as todo (todo.id)}
    <li animate:flip={{ duration: 200 }} out:fade>{todo.title}</li>
  {/each}
</ul>
```

A transition that returns `css` (as every transition in `svelte/transition` does) becomes a Web Animation, which the core plays. A custom transition that returns only a `tick` function calls into JavaScript on every frame instead. When you write your own, `css` is the better choice.

## How the core runs them

The host ticks the core on the display link (`CADisplayLink` on iOS and `Choreographer` on Android). On each frame, the core samples every running animation, restyles and lays out what changed, and hands the result to the host to draw. It calls into JavaScript only to fire events and settle promises.

Both hosts tick on the main thread, though, which is also where your JavaScript runs. A long task in a handler stalls animations just as it would in a browser. Neither host hands transforms or opacity to Core Animation or Android's render thread yet.

The [Chromium oracle](chromium-oracle) seeks animations to fixed times and compares the sampled values with Chromium's. In your own tests, the driver's [`clock`](driver#clock) operation pauses and advances the clock that animations follow.

## Reduced motion

`prefers-reduced-motion` follows the system setting (Reduce Motion on iOS and Remove animations on Android). Because neither the core nor a browser shortens your animations for you, turn down the ones that move things around:

```css
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }
}
```

`matchMedia` answers the same query and fires `change` when the setting changes. Svelte's `prefersReducedMotion` from `svelte/motion` works too, since it reads the same query. It's the easiest way to tone down a transition (the save button above uses it to fade without moving). On Android, native sheets, dialogs, and popups also skip their own animations when the setting is on. To try it without changing the device's settings, run [`sveltenative drive prefer reducedMotion=true`](driver#prefer).

## Limits

- view transitions aren't supported

The [CSS properties](css-properties#css-animations) reference lists exactly which animation and transition values the core accepts.
