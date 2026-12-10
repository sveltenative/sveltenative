---
title: Web Workers
---

Your app's JavaScript shares the main thread with touches, scrolling, and drawing (the [threads](threads) guide explains why). Move work that takes longer than a frame into a Web Worker to keep it off that thread. Workers use the same API on iOS, Android, and the web, and you create them with Vite's usual syntax:

```ts
/// file: src/lib/search.ts
const worker = new Worker(new URL("./search-worker.ts", import.meta.url), {
  type: "module",
});

worker.addEventListener("message", (event) => {
  console.log(event.data);
});
worker.postMessage({ query: "svelte" });
```

```ts
/// file: src/lib/search-worker.ts
addEventListener("message", (event) => {
  postMessage(search(event.data.query));
});
```

A `?worker` import works too, and so does `?worker&url` when you only need the script's URL:

```ts
import SearchWorker from "./search-worker.ts?worker";

const worker = new SearchWorker({ name: "search" });
```

## How workers run on a device

On iOS and Android, each worker gets its own thread and its own Hermes runtime, so a worker that runs for seconds never delays a frame. The plugin bundles each worker script, with its imports, into a single file. In development, the device loads that file from the dev server, and editing the worker or anything it imports reloads the app. Because a [release build](building-for-release) compiles each worker to Hermes bytecode and bundles it with the app, workers start offline.

`worker.terminate()` stops a worker even in the middle of a long loop. Reloading the app, whether in development or after a full-page navigation, also stops every worker it started, along with the workers those workers started.

## Messages

`postMessage` copies its value with the structured clone algorithm, as in a browser. That covers primitives, plain objects, arrays, `Date`, `RegExp`, `Map`, `Set`, `ArrayBuffer` and typed arrays, `Blob` and `File`, errors, and `BigInt`, with shared references and cycles intact. A value that can't be cloned, such as a function, throws a `DataCloneError` (with Chromium's message), and `structuredClone()` follows the same rules.

To hand over a large buffer, list it in the transfer list:

```ts
const pixels = new Uint8Array(width * height * 4);
worker.postMessage({ pixels }, [pixels.buffer]);
```

`MessageChannel` and `MessagePort` work on both sides of a worker. You can transfer a port to give a worker a direct line to another worker. `BroadcastChannel` reaches every worker and page context that joined the same channel name.

## Inside a worker

A worker's global scope, which is a `DedicatedWorkerGlobalScope` without the DOM, has the following:

- `self`, `name`, `postMessage`, `close()`, and the `message`, `messageerror`, and `error` events
- `importScripts()` in a classic worker
- `fetch`, `Headers`, `Request`, `Response`, `AbortController`, `WebSocket`, `EventSource`, and `XMLHttpRequest`
- `setTimeout`, `setInterval`, `queueMicrotask`, and `performance.now()`
- `crypto.getRandomValues()` and `crypto.randomUUID()`, `TextEncoder` and `TextDecoder`, `URL` and `URLSearchParams`, `atob` and `btoa`, streams, `Blob`, `File`, and `FormData`
- `structuredClone`, `MessageChannel`, `BroadcastChannel`, and nested `Worker`s
- `indexedDB` and `caches`, which share their data with the page
- `location` and `navigator`, read-only (`navigator.hardwareConcurrency` reports the device's CPU core count)

When a worker doesn't catch an error, it fires an `error` event on the worker's own scope first. If nothing there handles it, the `Worker` object in the page receives an `ErrorEvent` with the message, file, line, and column. A script that fails to load fires a plain `error` event instead.

## Limits on native

- A worker's network requests, IndexedDB requests, and Cache API calls run on the main thread, which means a busy main thread delays the results a worker is waiting for (the worker itself keeps running).
- In a worker, `Intl` is the part that Hermes builds in, because workers don't load the `Intl` polyfills.
- A worker's script can come from your app, its dev server, a `data:` URL, or a `blob:` URL. As in a browser, a script from another origin throws a `SecurityError`. `SharedWorker` and service workers aren't supported.
- A transferred buffer is copied into the worker's runtime, because there's no `SharedArrayBuffer` or `Atomics`.
