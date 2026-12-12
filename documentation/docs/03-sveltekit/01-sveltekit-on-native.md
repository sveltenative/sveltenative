---
title: SvelteKit on native
---

A SvelteKit app runs on iOS and Android with the same routes, `load` functions, and form actions it uses on the web. You import `sveltekit` from `@nativium/sveltekit/vite`, pass it the same config, and add `nativium` after it:

```ts
/// file: vite.config.ts
import { sveltekit } from "@nativium/sveltekit/vite";
import { nativium } from "@nativium/vite";
import adapter from "@sveltejs/adapter-node";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltekit({ adapter: adapter() }),
    nativium({
      app: {
        name: "Todos",
        id: "com.example.todos",
        origin: "https://todos.example.com",
      },
    }),
  ],
});
```

For the web build, `sveltekit` calls SvelteKit's own plugin, which leaves the web app unchanged. It also compiles the client half of your app for the native build.

## Where the code runs

On the web, SvelteKit splits your app between the server and the browser. On a device, the native app takes the browser's place, while the server stays where it was:

- server `load` functions, form actions, `+server.ts` endpoints, and `hooks.server.ts` run on the server, in Node
- universal `load` functions, `hooks.client.ts`, SvelteKit's client-side router, and your components run on the device, on Hermes

In development, the server is the Vite dev server that `nativium dev` starts. The device loads your app from it and talks to it over HTTP, the way a browser would:

```sh
pnpm nativium dev ios
```

In a [release build](building-for-release), the app's code is bundled into the app as bytecode. The server is your deployed SvelteKit app at `app.origin`. Route data, form actions, and API routes go there over the network, just as they would from a browser that had loaded your site.

There's no server-side rendering on a device. When the app starts, it renders the first route on the device, which means it first fetches that route's server data from `__data.json`. Every later navigation works the same way, as client-side navigation does in a browser. A route can opt in to [offline data](loading-data#offline-data), which lets the app render its first frame from the data it stored last time.

Requests from the device go through the platform's own networking (`URLSession` on iOS and OkHttp on Android) with the platform's cookie store, which is why the cookies your server sets travel with every later request, including the ones `load` and `use:enhance` make. `document.cookie` reads the same store.

## What the plugin does

There's no `src/main.ts` in a SvelteKit app. Instead, the integration generates the native entry from SvelteKit's own client entry, and along the way it:

- reproduces the attributes of `<html>` and `<body>` from `src/app.html`, along with the element that wraps `%sveltekit.body%` (or a `<div style="display: contents">` if there's no wrapper). Attributes that hold a `%sveltekit.*%` placeholder are left out (`%sveltekit.head%` has no effect)
- fetches the public environment variables that SvelteKit serves at `/_app/env.js` before the app starts
- keeps SvelteKit's guard against server-only modules: if client code imports something like `src/lib/server` or `$env/static/private`, the native build fails with `server_only_import`, just as the web build does
- copies the `__data.json` files of [prerendered](https://svelte.dev/docs/kit/page-options#prerender) routes into the native bundle, so that those routes load without the network
- gives the native build the same `version.name` as the web build, so that the app can tell when the server [moves on](#updates)

The options of `nativium` work as they do in any app: `app` names the release app and sets its origin. `intl` controls the `Intl` polyfills that the plugin adds for Hermes. `sveltekit` takes `preprocess` and `compilerOptions` next to the rest of your SvelteKit config, and its `ui` option swaps Bits UI imports for [native components](bits-ui).

`vite build` builds the web app with your adapter as usual, then writes the native bundle to `dist/native`. `nativium build ios` and `nativium build android` run that build and turn the bundle into an app.

## Updates

When you deploy a new version of your server, the apps people have installed keep their old code. They learn about the new version the way SvelteKit does in the browser. The app reads the `x-sveltekit-version` header on route data and form responses, fetches `/_app/version.json` when it comes back to the foreground, and polls on the interval you set with [`version.pollInterval`](https://svelte.dev/docs/kit/configuration#version). Once the versions differ, [`updated.current`](https://svelte.dev/docs/kit/$app-state#updated) is `true`:

```svelte
<!--- file: src/routes/+layout.svelte --->
<script lang="ts">
  import { updated } from "$app/state";

  let { children } = $props();
</script>

{#if updated.current}
  <p>A new version is available. Update the app to keep using it.</p>
{/if}

{@render children()}
```

In the browser, a navigation that fails after an update loads the new code with a full-page navigation. A native app's code ships in the app, so a reload would only run the old code again. The navigation renders the nearest `+error.svelte` instead and keeps the app running. Until people install the new version, their app keeps calling your routes, form actions, and `__data.json` as the old version did, which means you have to keep those working in every installed version, or ask people to update when `updated.current` is `true`.

## What works

Every one of these runs on the device and is covered by tests:

- routing with dynamic parameters and matchers, layouts, and nested `+error.svelte` pages with the results of `handleError`
- links, `goto`, preloading, scroll restoration, snapshots, and the [navigation lifecycle](routing-and-navigation)
- server and universal [`load` functions](loading-data), streamed promises, invalidation, and offline data
- [form actions](form-actions) with or without `use:enhance`, including `fail` and `redirect`
- full-page navigations, which keep the session history, `sessionStorage`, scroll positions, and snapshots
- the `updated` version check

## Limits

A _full-page_ navigation (a link with `data-sveltekit-reload` or an assignment to `location.href`) restarts the app at the new URL. In development, the app reloads from the dev server, while a release app reruns its bundled bytecode. That path hasn't been tested on Android yet.
