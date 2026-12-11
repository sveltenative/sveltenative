---
title: Threads
---

Your app's JavaScript runs on the platform's main thread, the same thread that UIKit and Android Views use to handle touches and draw. It's the arrangement you know from the browser, where a page's scripts share the main thread with rendering. It's also what lets a handler change the screen in the same frame as the touch that triggered it.

## What the main thread buys you

When the user taps, the host calls your handler directly and waits for it to return before it does anything else. Svelte applies your state changes, the renderer hands the resulting changes to the core in one synchronous call, and the host draws the result in the same pass:

```svelte
<script lang="ts">
  let liked = $state(false);
</script>

<!-- the heart fills in the frame the finger lifts -->
<button onclick={() => (liked = !liked)}>{liked ? "♥" : "♡"}</button>
```

Nothing on that path waits for an asynchronous round trip. That's also why `preventDefault` works ([events](events) covers this), and why reading layout with `getBoundingClientRect` or `getComputedStyle` gives you an up-to-date answer right away.

## What it costs

The flip side is the browser's old rule: while your code runs, nothing else on the main thread does. A handler that takes 200 ms freezes the app for 200 ms. Unlike Chrome, which can keep scrolling on another thread while a script runs, the native scroll views run on the main thread too. Touches, scrolling, CSS transitions, and CSS animations all wait for your code to return.

Because a frame at 60 Hz lasts about 16 ms, keep each piece of work comfortably under that. The driver's [`frames`](driver#frames) op scrolls a container and reports the long and dropped frames, which tells you whether you've kept to that budget.

## Heavy work

If work won't fit in a frame, start a [Web Worker](workers). On iOS and Android, each worker runs on its own thread with its own Hermes runtime, so the main thread keeps handling touches and drawing frames while the worker runs.

If work needs the DOM or your components, it can't move to a worker. Split it into chunks instead, and yield to the main thread between them so that touches and frames get their turn:

```ts
/// file: src/lib/search.ts
export async function buildIndex(posts: Array<Post>): Promise<Index> {
  const index = new Index();
  for (const [i, post] of posts.entries()) {
    index.add(post);
    // yield every 200 posts, so a frame can be drawn
    if (i % 200 === 199) await new Promise((resolve) => setTimeout(resolve));
  }
  return index;
}
```

## Hermes

On both platforms, your JavaScript runs on Hermes V1, the engine React Native uses, not on the JavaScriptCore or V8 engine a browser would use. A few things follow from that:

- a [release build](building-for-release) compiles your app to Hermes bytecode, which the app loads at launch without parsing any JavaScript
- the build lowers your syntax to ES2024 (and async generators further), which lets you write modern JavaScript and TypeScript as usual
- dynamic `import()` works, but it doesn't split anything off, because a release build puts the whole app in one bundle
- missing built-ins that libraries reach for (`Array.prototype.toSorted` and `Array.fromAsync`, along with the typed array `toSorted`, `toReversed`, and `with`) are filled in from core-js
- `Intl` is only partly built in. The plugin fills the gaps as each API is first used, which [web APIs](web-apis) covers

The hosts provide the timers and scheduling functions from the browser: `setTimeout`, `setInterval`, `queueMicrotask`, `performance.now()`, and `requestAnimationFrame`. The last one runs on the display's refresh (`CADisplayLink` on iOS and `Choreographer` on Android).
