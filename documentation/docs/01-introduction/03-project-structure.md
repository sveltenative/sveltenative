---
title: Project structure
---

`pnpm create nativium my-app` creates these files for a Nativium app, which is a Vite project:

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

With `--template sveltekit`, `src/` follows SvelteKit's layout instead, with `src/app.html` and `src/routes/+page.svelte` in place of `index.html`, `main.ts`, and `App.svelte`. `--tailwind` adds `src/app.css` (and, in a SvelteKit app, a `src/routes/+layout.svelte` that imports it).

## src/main.ts

The entry point mounts the root component:

```ts
/// file: src/main.ts
import { mount } from "svelte";
import App from "./App.svelte";

mount(App, { target: document.body });
```

The entry is the same on every platform. On iOS and Android, `document.body` is the body of Nativium's own document, whose elements become native views. To start from another file, pass `entry` to the `nativium` plugin (it defaults to `/src/main.ts`).

A SvelteKit app has no `main.ts`, since SvelteKit generates its own entry.

## index.html

This is the page the web version loads. The native build reads it too: it copies the title, the attributes of `<html>` and `<body>`, and the content of `<body>` into the document that the app starts with. It leaves out the scripts, because a native app starts from `entry`. Keep `viewport-fit=cover` in the viewport meta tag, so that `env(safe-area-inset-*)` reports the same insets in a browser as on a device (see [safe areas](units-and-safe-areas#safe-areas)).

## vite.config.ts

The Vite config adds two plugins. `svelte` compiles each component twice, once for the web and once for native. `nativium` builds the native app. `nativium` always comes last, because it works on the output of the plugins before it:

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({ app: { name: "my-app", id: "com.example.myapp" } }),
  ],
});
```

In a SvelteKit app, `sveltekit` from `@nativium/sveltekit/vite` replaces `svelte` and accepts the same config as SvelteKit's own plugin.

The `app` option of `nativium` describes the release app:

- `name` is the name under the app's icon, and defaults to the `name` in `package.json`
- `id` is the bundle identifier on iOS and the application ID on Android, and defaults to `com.example.` followed by the name
- `origin` is the origin the release app's pages load from, and defaults to `https://localhost` (a SvelteKit app sets it to its deployed server)

[Building for release](building-for-release) explains `origin`, and how the `version` in `package.json` becomes the app's version and build number.

## package.json

The scripts wrap the `nativium` [command line](cli):

- `dev`, `dev:ios`, and `dev:android` start the dev server and connect devices (see [devices and simulators](devices-and-simulators))
- `build` runs `vite build`
- `build:ios` and `build:android` build release apps
- `check` runs `svelte-check`

## pnpm-workspace.yaml

This file holds the pnpm settings for your app. It turns off the postinstall script of `core-js`, which Nativium depends on. Without that setting, `pnpm install` fails, because pnpm refuses to install a package whose build script you haven't allowed or denied.

## Generated folders

`.gitignore` already lists these folders, which get created as you work:

- `.nativium/` holds the address of the running dev server, the dev app projects that `nativium dev` builds (in `.nativium/dev-ios` and `.nativium/dev-android`), and the native projects that a release build generates (in `.nativium/ios` and `.nativium/android`)
- `dist/` holds build output (`dist/web` and `dist/native` from `vite build`) and the release apps in `dist/ios` and `dist/android`

There's no Xcode or Android Studio project to check in. Each release build generates one from the `app` options, so we recommend treating `.nativium/` as disposable.
