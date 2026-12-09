---
title: Project structure
---

`pnpm create sveltenative my-app` creates these files for a Svelte Native app, which is a Vite project:

```tree
my-app/
├ src/
│ ├ App.svelte
│ └ main.ts
├ .gitignore
├ index.html
├ package.json
├ pnpm-workspace.yaml
├ tsconfig.json
└ vite.config.ts
```

With `--kit`, `src/` follows SvelteKit's layout instead, with `src/app.html` and `src/routes/+page.svelte` in place of `index.html`, `main.ts`, and `App.svelte`. `--tailwind` adds `src/app.css` (and, with `--kit`, a `src/routes/+layout.svelte` that imports it).

## src/main.ts

The entry point mounts the root component:

```ts
/// file: src/main.ts
import { start } from "@sveltenative/core";
import App from "./App.svelte";

start(App);
```

`start` resolves to a different module on each side. On the web it calls Svelte's `mount` with `document.body` as the target. On iOS and Android it mounts the component with Svelte Native's renderer, which turns elements into native views. You don't need to branch on the platform yourself. To start from another file, pass `entry` to the Vite plugin (it defaults to `/src/main.ts`).

A SvelteKit app has no `main.ts`, since SvelteKit generates its own entry.

## index.html

This is the page the web version loads. Native apps don't read it: they start from the entry point directly. Keep `viewport-fit=cover` in the viewport meta tag, so that `env(safe-area-inset-*)` reports the same insets in a browser as on a device (see [safe areas](units-and-safe-areas#safe-areas)).

## vite.config.ts

The Vite config adds Svelte Native's plugins, which compile each component twice, once for the web and once for native:

```ts
/// file: vite.config.ts
import { sveltenative } from "@sveltenative/core/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    ...sveltenative({ app: { name: "my-app", id: "com.example.myapp" } }),
  ],
});
```

In a SvelteKit app, `sveltenative` replaces SvelteKit's `sveltekit` plugin, and its `kit` option takes the same SvelteKit config.

The `app` option describes the release app:

- `name` is the name under the app's icon, and defaults to the `name` in `package.json`
- `id` is the bundle identifier on iOS and the application ID on Android, and defaults to `com.example.` followed by the name
- `origin` is the origin the release app's pages load from, and defaults to `https://localhost` (a SvelteKit app sets it to its deployed server)

[Building for release](building-for-release) explains `origin`, and how the `version` in `package.json` becomes the app's version and build number.

## package.json

The scripts wrap the `sveltenative` [command line](cli):

- `dev`, `dev:ios`, and `dev:android` start the dev server and connect devices (see [devices and simulators](devices-and-simulators))
- `build` runs `vite build`
- `build:ios` and `build:android` build release apps
- `check` runs `svelte-check`

## pnpm-workspace.yaml

This file holds the pnpm settings for the app. It turns off the postinstall script of `core-js`, which `@sveltenative/core` depends on. Without that setting, `pnpm install` fails, because pnpm refuses to install a package whose build script you haven't allowed or denied.

## Generated folders

`.gitignore` already lists these folders, which get created as you work:

- `.sveltenative/` holds the address of the running dev server, the dev app projects that `sveltenative dev` builds (in `.sveltenative/dev-ios` and `.sveltenative/dev-android`), and the native projects that a release build generates (in `.sveltenative/ios` and `.sveltenative/android`)
- `dist/` holds build output (`dist/web` and `dist/native` from `vite build`) and the release apps in `dist/ios` and `dist/android`

There's no Xcode or Android Studio project to check in. Each release build generates one from the `app` options, so we recommend treating `.sveltenative/` as disposable.
