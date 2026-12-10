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

On `window`, you'll find `matchMedia` (which answers from the device and fires `change`), `getComputedStyle`, the `innerWidth` and `innerHeight` pair (which fires `resize` on `window` when the screen size changes), `devicePixelRatio` (the screen's scale, which changes along with `matchMedia('(resolution: …)')` when the app moves to another screen), `scrollTo` and `scrollY`, `visualViewport` (which shrinks by the keyboard's height and fires `resize`), `requestAnimationFrame` on the display link, `IntersectionObserver`, `ResizeObserver`, and `MutationObserver`. `window.open` hands its URL to the system, as does a link (or a change to `location`) that goes to another origin.

`navigator.share` opens the platform's share sheet with the `title`, `text`, and `url` you pass. Files can't be shared, so `navigator.canShare` returns `false` for data with `files`. On iOS, the promise settles when the sheet closes and rejects with an `AbortError` if the user cancels, while on Android it resolves once the sheet opens. `navigator.clipboard.readText` and `writeText` read and write the system clipboard.

Some of it is thinner than a browser's:

- `querySelectorAll`, `children`, and `childNodes` return plain arrays rather than live collections
- `scrollIntoView()` scrolls the page so that the element's top is at the top of the viewport, and ignores its options and any scroll container in between
- `ResizeObserver` reports the border box size in every field, including `contentRect`
- a selection over text that isn't editable exists only in JavaScript: `getSelection()` and `Range` work over the tree, but the screen shows no highlight, and the user can't select that text with a touch
- `attachShadow`, `document.importNode`, and `document.createEvent` throw a `NotSupportedError` (construct events with `new CustomEvent(...)` instead)

## Selection

Text inputs and textareas share their selection with the native text field, in both directions and synchronously. `selectionStart`, `selectionEnd`, `selectionDirection`, `setSelectionRange()`, `setRangeText()`, and `select()` read and move the native selection, and a selection the user makes shows up in them right away. Both fire `selectionchange` and `select`, as Chromium does, and `getSelection()` reports its selected text while a field has focus.

`document.createRange()`, `Range`, and the rest of `Selection` follow the DOM standard over the element tree, and ranges update as the tree changes.

## Forms

When `accept` lists only image and video types, clicking a file input opens the system photo picker; otherwise it opens the system document picker. `multiple` lets the user pick more than one file. Each picked file arrives in `files` as a `File` object that holds its data in memory. A `FormData` built from the form includes them.

`reportValidity()` and a submit that an invalid field blocks show the field's `validationMessage` in a native bubble next to the field, as mobile Safari and Chrome do.

## Frames

On iOS and Android, an `<iframe>` is a native web view (`WKWebView` on iOS or Android's `WebView`). Because the core places it in the iframe's box, it scrolls with the page and follows the clipping, `border-radius`, transforms, and opacity of the elements around it. Inside it, the frame's page runs in the platform's real browser engine. Screen readers reach the content inside. A script that injects an iframe (a YouTube embed or a payment form, for example) works without changes when the rest of its code uses only the DOM APIs that the facade has. Cloudflare Turnstile doesn't work yet, because it draws its frame inside a shadow root.

`src`, `srcdoc`, `name`, `sandbox`, `allow`, `referrerpolicy`, and `loading="lazy"` behave as they do in a browser. The iframe, which defaults to 300×150 until you give it another size, fires `load` when its page loads. `contentWindow` is the frame's cross-origin window, so `postMessage` works in both directions:

```svelte
<!--- file: Embed.svelte --->
<script lang="ts">
  const origin = "https://widgets.example.com";
  let frame = $state<HTMLIFrameElement>();

  function received(event: MessageEvent) {
    if (event.source !== frame?.contentWindow) return;
    console.log(event.origin, event.data);
  }
</script>

<svelte:window onmessage={received} />

<iframe
  bind:this={frame}
  src="{origin}/embed"
  title="Widget"
  onload={() => frame?.contentWindow?.postMessage("hello", origin)}
></iframe>
```

Messages use the structured clone algorithm. The `event.origin` and `event.source` you get are what a browser would give you. A message that the frame posts to `window.parent` reaches the `message` listeners on your page. Links and `window.open` calls inside the frame that open a new window go to the system, as other links do. A frame that navigates the top-level page navigates your app.

A frame keeps its cookies and storage per origin in the platform's web data store, as a browser does for third-party frames. It doesn't share the cookie store that `fetch` and `document.cookie` use. `contentDocument` is always `null`, even for a `srcdoc` frame, because the frame's document lives in another engine.

In the headless host, an iframe takes up its box and fires `load`, but no page runs inside it.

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

A request body can be a `ReadableStream` (with `duplex: "half"`), which the host sends chunk by chunk as the stream produces it. Chromium streams an upload only over HTTP/2, while the hosts also stream over HTTP/1.1.

`URL` and `URLSearchParams` (from `whatwg-url-minimum`), `structuredClone`, `crypto.getRandomValues`, and `crypto.randomUUID` are there too. The random values come from the platform's secure random source, but there's no `crypto.subtle`.

## WebSocket, EventSource, and XMLHttpRequest

`WebSocket` runs on URLSessionWebSocketTask on iOS and on OkHttp on Android. It has the whole API: subprotocols, text and binary messages (with `binaryType` set to `"blob"` or `"arraybuffer"`), `bufferedAmount`, and close codes and reasons.

`EventSource` comes from the `eventsource` package, which runs over the facade's `fetch`. It reconnects after a dropped connection, sends `Last-Event-ID`, and follows the server's `retry`.

`XMLHttpRequest` is also built on `fetch`, with progress and upload events, `timeout`, `abort()`, and every `responseType` except `"document"` (which gives `null`). A synchronous request throws an `InvalidAccessError`.

## Storage

`localStorage` and `sessionStorage` are synchronous, as on the web:

```ts
localStorage.setItem("todos", JSON.stringify(todos));
const saved = JSON.parse(localStorage.getItem("todos") ?? "[]");
```

`localStorage` loads from a SQLite store in the host once at launch and keeps the items in memory. Each change is written through to the store. It holds at most 5,000,000 characters (keys plus values), beyond which `setItem` throws a `QuotaExceededError`. `sessionStorage` lives in the host's memory for as long as the app runs. It survives a reload and a full-page navigation but is gone after the app restarts, as a browser tab's is after you close it.

IndexedDB is available too, and libraries such as idb, Dexie, and localForage run unchanged:

```ts
import { openDB } from "idb";

const db = await openDB("notes", 1, {
  upgrade(db) {
    db.createObjectStore("notes", { keyPath: "id", autoIncrement: true });
  },
});

await db.add("notes", { text: "Buy milk", created: new Date() });
```

The engine is [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB), which runs in JavaScript and keeps each database in memory. The first `open()` of a database after the app starts loads all of it from a SQLite store in the host. The host reads that store on a background thread. Then the facade copies the records into memory in slices of a few milliseconds each, so that loading a large database doesn't drop frames. When a transaction commits, the host writes its changes to the store in one batch. Because `complete` fires only after they're saved, a committed transaction survives the app being killed. Values are copied with `structuredClone`, which handles `Date`, `Map`, `Set`, typed arrays, `Blob`, and `File`. Because an open database lives in memory, IndexedDB on native suits data that fits comfortably in RAM.

The Cache API has `caches` and the whole `Cache` interface (`match()`, `matchAll()`, `add()`, `addAll()`, `put()`, `delete()`, and `keys()`), with `Vary` matching and the `ignoreSearch`, `ignoreMethod`, and `ignoreVary` options. A cached response's body stays in the host store until `match()` reads it, so a large cache doesn't take up memory. Without a service worker, nothing puts a cache in front of `fetch` for you.

IndexedDB and the Cache API belong to the app's origin. They survive app restarts and are gone once the user clears the app's data. `navigator.storage.estimate()` reports how much the app stores and its quota. Because the system doesn't evict an app's data, `navigator.storage.persist()` resolves to `true`.

There's no `storage` event on native.

## `Intl`

Hermes ships only part of `Intl`. On iOS it has `NumberFormat`, `DateTimeFormat`, `Collator`, and `getCanonicalLocales`, but not `Locale`, `PluralRules`, `RelativeTimeFormat`, `ListFormat`, `DisplayNames`, `Segmenter`, or `supportedValuesOf`. Its `NumberFormat` also ignores options like `notation` and has no `formatToParts`. Plenty of libraries reach for these at startup, such as i18n runtimes that construct `Intl.Locale` and date libraries that call `formatToParts`.

So the Vite plugin adds the [FormatJS](https://formatjs.github.io) polyfills to the native build. When the app starts, FormatJS's own checks decide which APIs Hermes lacks or gets wrong. Each API that needs a polyfill waits behind a getter on `Intl` (and behind `toLocaleString` and its siblings on numbers and dates) until you first use it, at which point it loads its code and locale data. `Intl.DurationFormat` loads the same way.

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

`navigator.language` and `navigator.languages` follow the device's preferred languages, as in a browser. If you bundled that language, a polyfill that stands in for an `Intl` API uses `navigator.language` as its default locale, the same locale a native `Intl` reports. If you didn't, the polyfill formats in `en-US`. The plugin always bundles `en`, because some libraries ask for `en-US` by name.

## `document.fonts`

`document.fonts` lists a `FontFace` for each [`@font-face`](fonts) rule in your styles, with Chromium's statuses and the `loading`, `loadingdone`, and `loadingerror` events, so that you can wait for a face before you measure text:

```ts
await document.fonts.load("600 16px Inter");
```

The set holds only the faces that come from `@font-face` rules. The `FontFace` constructor throws a `TypeError`, and `add()` accepts only a face that's already in the set. `delete()` and `clear()` do nothing.

## What isn't there

These have no native version yet. Code that needs them should check that they exist first, or run only in the web build:

- shadow DOM and custom elements
- `<canvas>` drawing, `<video>`, and `<audio>`
