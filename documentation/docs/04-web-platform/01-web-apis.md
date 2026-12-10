---
title: Web APIs
---

On iOS and Android, your components run on Hermes rather than in a browser, so there's no real `document` or `window`. Svelte Native gives them a _DOM facade_ instead, which is JavaScript over the core and the host. It covers the element tree, events, `fetch`, storage, and the other web APIs that components and libraries reach for. In the web build, all of these are the browser's own.

Where the facade has an API, it behaves as it does in Chromium, except for the known exceptions below.

## Elements and the document

Inside an attachment, an effect, or an event handler, you can read and call most of what you would in a browser. This feed loads more posts when a marker comes within 800px of the screen:

```svelte
<!--- file: Feed.svelte --->
<script lang="ts">
  let { feed } = $props();

  function more(node: HTMLElement) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) feed.load();
      },
      { rootMargin: "800px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }
</script>

<p {@attach more}>Loading posts…</p>
```

Elements have their attributes and properties (`id`, `classList`, `dataset`, `style`, `value`, `checked`, and so on), tree traversal, `querySelector` and `querySelectorAll` (matched by the core's own selector engine), `matches` and `closest`, `innerHTML` and `insertAdjacentHTML`, and `focus`, `blur`, and `click`. Geometry reads (like `getBoundingClientRect()`, `offsetWidth`, `clientHeight`, and `scrollTop`) are synchronous calls into the core, which applies any pending changes first. They cost about what a forced layout costs in a browser.

The document has `getElementById`, `querySelector`, `activeElement`, `title`, `cookie`, `elementFromPoint`, and `visibilityState`, which changes (with `visibilitychange`, `pagehide`, and `pageshow`) when the app goes to the background and comes back. `document.cookie` reads and writes the cookie store that `fetch` uses, except for `HttpOnly` cookies.

On `window`, you'll find `matchMedia` (which answers from the device and fires `change`), `getComputedStyle`, the `innerWidth` and `innerHeight` pair (which fires `resize` on `window` when the screen size changes), `scrollTo` and `scrollY`, `visualViewport` (which shrinks by the keyboard's height and fires `resize`), `requestAnimationFrame` on the display link, `IntersectionObserver`, and `ResizeObserver`. `window.open` hands its URL to the system, as does a link (or a change to `location`) that goes to another origin.

`navigator.share` opens the platform's share sheet with the `title`, `text`, and `url` you pass. Files can't be shared, so `navigator.canShare` returns `false` for data with `files`. On iOS, the promise settles when the sheet closes and rejects with an `AbortError` if the user cancels, while on Android it resolves once the sheet opens. `navigator.clipboard.readText` and `writeText` read and write the system clipboard.

Some of it is thinner than a browser's:

- `querySelectorAll`, `children`, and `childNodes` return plain arrays rather than live collections
- `scrollIntoView()` scrolls the page so that the element's top is at the top of the viewport, and ignores its options and any scroll container in between
- `ResizeObserver` reports the border box size in every field, including `contentRect`
- `devicePixelRatio` is always `1`
- `getSelection()` always reports an empty selection, and `setSelectionRange()` does nothing
- `MutationObserver` exists, but it never reports a mutation
- `attachShadow`, `document.importNode`, and `document.createEvent` throw a `NotSupportedError` (construct events with `new CustomEvent(...)` instead)

## `fetch` and streams

`fetch`, `Headers`, `Request`, `Response`, and `AbortController` follow the Fetch standard. They're written in JavaScript over a small transport in each host (URLSession on iOS and OkHttp on Android), with requests sharing the platform's cookie store and HTTP cache.

A relative URL resolves against the app's page origin, which is the dev server in development and the `app.origin` option in a [release build](building-for-release). In a release build, the host answers a `GET` or `HEAD` request to that origin from the files bundled into the app when one matches the path. Every other request goes to the network.

Response bodies stream, which lets you read them chunk by chunk as they arrive:

```ts
const response = await fetch("/api/events", { signal });
const lines = response.body!.pipeThrough(new TextDecoderStream()).getReader();

while (true) {
  const { done, value } = await lines.read();
  if (done) break;
  console.log(value);
}
```

Aborting the signal or canceling the body stream cancels the request in the host. A network failure rejects with a `TypeError`, as in a browser, while an HTTP error status still resolves with a `Response`. `ReadableStream`, `WritableStream`, `TransformStream`, `TextDecoderStream`, and `TextEncoderStream` come from `web-streams-polyfill`, and `FormData` (along with `Blob` and `File`) encodes as multipart the way a browser does.

A request body can be a stream (with `duplex: "half"`), but uploads don't stream, because the facade reads the stream to the end before it sends anything. `FormData` built from a form leaves out file inputs.

`URL` and `URLSearchParams` (from `whatwg-url-minimum`), `structuredClone`, `crypto.getRandomValues`, and `crypto.randomUUID` are there too. The random values come from the platform's secure random source, but there's no `crypto.subtle`.

## Storage

`localStorage` and `sessionStorage` are synchronous, as on the web:

```ts
localStorage.setItem("todos", JSON.stringify(todos));
const saved = JSON.parse(localStorage.getItem("todos") ?? "[]");
```

`localStorage` loads from a SQLite store in the host once at launch and keeps the items in memory. Each change is written through to the store. It holds at most 5,000,000 characters (keys plus values), beyond which `setItem` throws a `QuotaExceededError`. `sessionStorage` lives only in memory and is gone when the app's JavaScript reloads, which includes a full-page navigation.

There's no IndexedDB, Cache API, or `storage` event on native.

## `Intl`

Hermes ships only part of `Intl`. On iOS it has `NumberFormat`, `DateTimeFormat`, `Collator`, and `getCanonicalLocales`, but not `Locale`, `PluralRules`, `RelativeTimeFormat`, `ListFormat`, `DisplayNames`, `Segmenter`, or `supportedValuesOf`. Its `NumberFormat` also ignores options like `notation` and has no `formatToParts`. Plenty of libraries reach for these at startup, such as i18n runtimes that construct `Intl.Locale` and date libraries that call `formatToParts`.

So the Vite plugin adds the [FormatJS](https://formatjs.github.io) polyfills to the native build. When the app starts, FormatJS's own checks decide which APIs Hermes lacks or gets wrong. Each API that needs a polyfill waits behind a getter on `Intl` (and behind `toLocaleString` and its siblings on numbers and dates) until you first use it, at which point it loads its code and locale data. The polyfills don't include `Intl.DurationFormat`, which native doesn't have.

Locale data comes from the plugin's `intl` option:

```ts
/// file: vite.config.ts
import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: sveltenative({ intl: { locales: ["en", "tr"] } }),
});
```

Without `locales`, the plugin reads them from a Paraglide project's `project.inlang/settings.json`, or falls back to `en`; `DateTimeFormat` brings every time zone and uses the device's. To turn the polyfills off, set `intl: false`.

This isn't free. With one locale, the polyfills add 1.55 MB minified (423 KB gzipped), plus about 330 KB for each extra locale. The first use of each API costs time too: about 10 ms for `PluralRules`, 21 ms for `NumberFormat`, and around 180 ms for `DateTimeFormat`, measured on the iOS simulator.

`navigator.language` and `navigator.languages` follow the device's preferred languages, as in a browser. When a polyfill stands in, its default locale is the first of those languages that you bundled, or `en` otherwise. The plugin always bundles `en`, because some libraries ask for `en-US` by name.

## `document.fonts`

`document.fonts` lists a `FontFace` for each [`@font-face`](fonts) rule in your styles, with Chromium's statuses and the `loading`, `loadingdone`, and `loadingerror` events, so that you can wait for a face before you measure text:

```ts
await document.fonts.load("600 16px Inter");
```

The set holds only the faces that come from `@font-face` rules. The `FontFace` constructor throws a `TypeError`, and `add()` accepts only a face that's already in the set. `delete()` and `clear()` do nothing.

## What isn't there

These have no native version yet. Code that needs them should check that they exist first, or run only in the web build:

- `WebSocket`, `EventSource`, and `XMLHttpRequest`
- Web Workers
- IndexedDB and the Cache API
- shadow DOM and custom elements
- `<canvas>` drawing, `<video>`, and `<audio>`
