---
title: @sveltenative/core/vite
---

<!-- generated: vite -->

```ts
import { sveltenative } from "@sveltenative/core/vite";
```

<!-- end generated -->

## sveltenative

Returns the Vite plugins that build your app for iOS, Android, and the web. Spread them into `plugins` in `vite.config.ts`.

Without `kit`, the plugins compile the app that `entry` mounts (`/src/main.ts` by default) and pass `svelte` on to the Svelte plugin. With `kit`, they build a SvelteKit app instead of the `sveltekit()` plugin. In that mode, the function returns a promise. In both modes, `ui` aliases Bits UI and Vaul to the native components of [`@sveltenative/ui`](sveltenative-ui) (`true` by default), `intl` sets up the [`Intl` polyfills](web-apis#intl), and `app` describes the release app.

<!-- generated: vite-sveltenative -->

```ts
export function sveltenative(options?: {
  ui?: boolean;
  intl?: IntlOptions;
  app?: AppOptions;
  entry?: string;
  svelte?: Parameters<typeof svelte>[0];
  kit?: never;
}): Array<Plugin>;
export function sveltenative(options: {
  ui?: boolean;
  intl?: IntlOptions;
  app?: AppOptions;
  kit: KitOptions;
  entry?: never;
  svelte?: never;
}): Promise<Array<Plugin>>;
```

<!-- end generated -->

## Types

### AppOptions

Describes the release app. [Building for release](building-for-release#the-app-option) covers each option.

<!-- generated: vite-AppOptions -->

```ts
export type AppOptions = {
  name?: string;
  id?: string;
  origin?: string;
  icon?: string;
  splash?: { image?: string; background?: string };
};
```

<!-- end generated -->

### IntlOptions

Lists the locales whose data the `Intl` polyfills bundle; setting `false` turns the polyfills off (see [`Intl`](web-apis#intl)).

<!-- generated: vite-IntlOptions -->

```ts
export type IntlOptions = false | { locales?: Array<string> };
```

<!-- end generated -->

### KitOptions

SvelteKit's `kit` config, plus the `preprocess` and `compilerOptions` that SvelteKit would otherwise read from your Svelte config. See [SvelteKit on native](sveltekit-on-native).

<!-- generated: vite-KitOptions -->

```ts
export type KitOptions = Record<string, unknown> & {
  appDir?: string;
  files?: { src?: string; appTemplate?: string };
  paths?: { base?: string; assets?: string };
  version?: { name?: string; pollInterval?: number };
  outDir?: string;
  preprocess?: unknown;
  compilerOptions?: CompileOptions;
};
```

<!-- end generated -->
