---
title: SvelteKit on native
---

A SvelteKit app runs on iOS and Android with the same routes, `load` functions, and form actions it uses on the web. You swap SvelteKit's Vite plugin for `sveltenative` and pass the same config to its `kit` option:

```ts
/// file: vite.config.ts
import adapter from "@sveltejs/adapter-node";
import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltenative({
      kit: { adapter: adapter() },
      app: {
        name: "Todos",
        id: "com.example.todos",
        origin: "https://todos.example.com",
      },
    }),
  ],
});
```

`sveltenative` calls `sveltekit()` with `kit` for the web build, which leaves the web app unchanged. It also adds a native build, which compiles the client half of your app for the native renderer.

## Where the code runs

On the web, SvelteKit splits your app between the server and the browser. On a device, the native app takes the browser's place, while the server stays where it was:

- server `load` functions, form actions, `+server.ts` endpoints, and `hooks.server.ts` run on the server, in Node
- universal `load` functions, `hooks.client.ts`, SvelteKit's client-side router, and your components run on the device, on Hermes

In development, the server is the Vite dev server that `sveltenative dev` starts. The device loads your app from it and talks to it over HTTP, the way a browser would:

```sh
pnpm sveltenative dev --ios
```

In a [release build](building-for-release), the app's code is bundled into the app as bytecode. The server is your deployed SvelteKit app at `app.origin`. Route data, form actions, and API routes go there over the network, just as they would from a browser that had loaded your site.

There's no server-side rendering on a device. When the app starts, it renders the first route on the device, which means it first fetches that route's server data from `__data.json`. Every later navigation works the same way, as client-side navigation does in a browser.

Requests from the device go through the platform's own networking (`URLSession` on iOS and OkHttp on Android) with the platform's cookie store, which is why the cookies your server sets travel with every later request, including the ones `load` and `use:enhance` make. `document.cookie` reads the same store.

## What the plugin does

There's no `src/main.ts` in a SvelteKit app. Instead, the plugin generates the native entry from SvelteKit's own client entry. As part of that, it:

- reproduces the attributes of `<html>` and `<body>` from `src/app.html`, along with the element that wraps `%sveltekit.body%` (or a `<div style="display: contents">` if there's no wrapper). Attributes that hold a `%sveltekit.*%` placeholder are left out (`%sveltekit.head%` has no effect)
- fetches the public environment variables that SvelteKit serves at `/_app/env.js` before the app starts
- keeps SvelteKit's guard against server-only modules: if client code imports something like `src/lib/server` or `$env/static/private`, the native build fails with `server_only_import`, just as the web build does
- copies the `__data.json` files of [prerendered](https://svelte.dev/docs/kit/page-options#prerender) routes into the native bundle, so those routes load without the network

The other options work as they do in any Svelte Native app: `app` names the release app and sets its origin, `ui` swaps Bits UI imports for [native components](bits-ui), and `intl` controls the `Intl` polyfills that the plugin adds for Hermes. Put `preprocess` and `compilerOptions` inside `kit`, as you would for `sveltekit()`, since the plugin's `svelte` option is only for apps without SvelteKit.

`vite build` builds the web app with your adapter as usual, then writes the native bundle to `dist/native`. `sveltenative build ios` and `sveltenative build android` run that build and turn the bundle into an app.

## What works

Every one of these runs on the device and is covered by tests:

- routing with dynamic parameters and matchers, layouts, and nested `+error.svelte` pages with the results of `handleError`
- links, `goto`, preloading, scroll restoration, snapshots, and the [navigation lifecycle](routing-and-navigation)
- server and universal [`load` functions](loading-data), streamed promises, and invalidation
- [form actions](form-actions) with `use:enhance`, including `fail` and `redirect`

## Limits

A few parts aren't settled yet:

- a _full-page_ navigation (a link with `data-sveltekit-reload`, an assignment to `location.href`, or a form without `use:enhance`) restarts the app at the new URL. In development, the app reloads from the dev server. A release app reruns its bundled bytecode, which hasn't been tested on a device yet
- a full-page navigation also loses `sessionStorage`, which lives in the JavaScript context, along with the scroll positions and snapshots SvelteKit keeps there
- the first frame waits on the network, because the first route's server data arrives over `__data.json` before anything renders (a prerendered route's data comes from the bundle instead)
- an installed app keeps calling a server that may have moved on, because the app never checks its version against the server
