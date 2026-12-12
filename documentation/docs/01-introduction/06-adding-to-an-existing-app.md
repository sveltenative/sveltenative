---
title: Adding to an existing app
---

Nativium runs an existing Svelte 5 app on iOS and Android without a rewrite, as long as it's built with Vite. The web version keeps working as before. The steps for a plain Svelte app come first, then the ones for SvelteKit.

Install the Svelte integration, the Vite plugin, and the command line:

```sh
pnpm add @nativium/svelte
pnpm add -D nativium @nativium/vite
```

With pnpm, `pnpm add` fails until you allow or deny the postinstall script of `core-js`, which Nativium depends on. Because Nativium doesn't need that script, deny it in `pnpm-workspace.yaml`:

```yaml
/// file: pnpm-workspace.yaml
allowBuilds:
  core-js: false
```

## A Svelte app

In your Vite config, import `svelte` from `@nativium/svelte/vite` instead of `@sveltejs/vite-plugin-svelte`, and add `nativium` after it:

```ts
/// file: vite.config.ts
import { svelte } from "@nativium/svelte/vite";
import { nativium } from "@nativium/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    nativium({ app: { name: "Notes", id: "com.example.notes" } }),
  ],
});
```

`svelte` applies the options of the Svelte plugin it replaces (such as `preprocess` and `compilerOptions`) to both the web and native builds. The `app` option of `nativium` names the release app (see [project structure](project-structure#viteconfigts)).

Your entry stays as it is. The native build starts from `/src/main.ts`, but if your entry lives elsewhere, pass it as `entry`:

```ts
nativium({ entry: "/src/index.ts" });
```

The native build also copies the content of `<body>` from `index.html`, which means that an app that mounts into an element such as `#app` finds that element on a device. Keep `viewport-fit=cover` in the viewport meta tag, so that [safe areas](units-and-safe-areas#safe-areas) match on the web.

## A SvelteKit app

Nativium works with SvelteKit 3 too. Install `@nativium/sveltekit`, import `sveltekit` from it instead of `@sveltejs/kit/vite`, and add `nativium` after it:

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
        name: "Notes",
        id: "com.example.notes",
        origin: "https://notes.example.com",
      },
    }),
  ],
});
```

Since SvelteKit generates the entry, there's nothing to change there, but you do need to set `origin` to the address where the app is deployed. A release app runs its pages on the device but fetches server data, form actions, and API routes from that origin, as [building for release](building-for-release) explains. [SvelteKit on native](sveltekit-on-native) covers what changes for routing and loading data.

## Scripts and ignored files

Add scripts for the devices and for release builds:

```json
/// file: package.json
{
  "scripts": {
    "dev:ios": "nativium dev ios",
    "dev:android": "nativium dev android",
    "build:ios": "nativium build ios",
    "build:android": "nativium build android"
  }
}
```

Then add `.nativium/` to `.gitignore`. That folder holds the dev server's address and the native projects that release builds generate.

## What to expect

Run `pnpm dev:ios` and watch the terminal. The compiler warns about any CSS your components use that native doesn't support yet, with the file and line ([compiler warnings](compiler-warnings) lists them). The device logs any error the app throws.

Existing apps usually need changes in these places:

- styles that rely on unsupported CSS, which the warnings point to
- code that calls a browser API the native DOM doesn't have yet (see [web APIs](web-apis))
- libraries that do either of those inside `node_modules`, where the warnings don't reach
- Bits UI components, which draw with native controls once you add `@nativium/ui` (see [Bits UI on native](bits-ui))

[Known differences](known-differences) lists what still behaves differently from a browser.
