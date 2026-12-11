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
export function sveltenative(
  options?: (AppConfig & {
    ui?: boolean;
    intl?: IntlOptions;
    app?: AppOptions;
  }) & { entry?: string; svelte?: Parameters<typeof svelte>[0]; kit?: never },
): Array<Plugin>;
export function sveltenative(
  options: (AppConfig & {
    ui?: boolean;
    intl?: IntlOptions;
    app?: AppOptions;
  }) & { kit: KitOptions; entry?: never; svelte?: never },
): Promise<Array<Plugin>>;
```

<!-- end generated -->

## Types

### AndroidProject

The Android project that `hooks.android` receives before the build writes it: the manifest additions, the Gradle plugins and dependencies, and the R8 rule files.

<!-- generated: vite-AndroidProject -->

```ts
export type AndroidProject = {
  manifest: {
    permissions?: Array<string | { name: string; maxSdkVersion: number }>;
    features?: Array<{ name: string; required?: boolean }>;
    queries?: Array<
      | { package: string }
      | {
          intent: {
            actions: Array<string>;
            categories?: Array<string>;
            data?: Array<{
              scheme?: string;
              host?: string;
              pathPrefix?: string;
              mimeType?: string;
            }>;
            autoVerify?: boolean;
          };
        }
    >;
    metaData?: Record<string, string>;
    intentFilters?: Array<{
      actions: Array<string>;
      categories?: Array<string>;
      data?: Array<{
        scheme?: string;
        host?: string;
        pathPrefix?: string;
        mimeType?: string;
      }>;
      autoVerify?: boolean;
    }>;
    services?: Array<{
      name: string;
      exported?: boolean;
      permission?: string;
      authorities?: string;
      foregroundServiceType?: string;
      intentFilters?: Array<{
        actions: Array<string>;
        categories?: Array<string>;
        data?: Array<{
          scheme?: string;
          host?: string;
          pathPrefix?: string;
          mimeType?: string;
        }>;
        autoVerify?: boolean;
      }>;
      metaData?: Record<string, string>;
    }>;
    receivers?: Array<{
      name: string;
      exported?: boolean;
      permission?: string;
      authorities?: string;
      foregroundServiceType?: string;
      intentFilters?: Array<{
        actions: Array<string>;
        categories?: Array<string>;
        data?: Array<{
          scheme?: string;
          host?: string;
          pathPrefix?: string;
          mimeType?: string;
        }>;
        autoVerify?: boolean;
      }>;
      metaData?: Record<string, string>;
    }>;
    providers?: Array<{
      name: string;
      exported?: boolean;
      permission?: string;
      authorities?: string;
      foregroundServiceType?: string;
      intentFilters?: Array<{
        actions: Array<string>;
        categories?: Array<string>;
        data?: Array<{
          scheme?: string;
          host?: string;
          pathPrefix?: string;
          mimeType?: string;
        }>;
        autoVerify?: boolean;
      }>;
      metaData?: Record<string, string>;
    }>;
  };
  gradle: {
    plugins: Array<{ id: string; version?: string }>;
    dependencies: Array<string>;
    proguard: Array<string>;
  };
};
```

<!-- end generated -->

### AppConfig

The native settings of `sveltenative()` are listed key by key in [Native settings](building-for-release#native-settings).

<!-- generated: vite-AppConfig -->

```ts
export type AppConfig = {
  native?: {
    ios?: {
      sources?: string;
      info?: Record<string, PlistValue>;
      purposes?: Record<string, string>;
      entitlements?: Record<string, PlistValue>;
      privacy?: {
        tracking?: boolean;
        trackingDomains?: Array<string>;
        collectedDataTypes?: Array<Record<string, PlistValue>>;
        accessedApiTypes?: Array<{ type: string; reasons: Array<string> }>;
      };
      packages?: Array<{
        url: string;
        from?: string;
        exact?: string;
        products: Array<string>;
      }>;
      frameworks?: Array<string>;
      resources?: Array<string>;
      settings?: Record<string, string>;
      backgroundModes?: Array<string>;
      urlSchemes?: Array<string>;
      extensions?: Array<{
        name?: string;
        kind:
          | "notification-service"
          | "notification-content"
          | "widget"
          | "share"
          | "intents";
        sources: string;
        info?: Record<string, PlistValue>;
        entitlements?: Record<string, PlistValue>;
      }>;
    };
    android?: {
      sources?: string;
      manifest?: {
        permissions?: Array<string | { name: string; maxSdkVersion: number }>;
        features?: Array<{ name: string; required?: boolean }>;
        queries?: Array<
          | { package: string }
          | {
              intent: {
                actions: Array<string>;
                categories?: Array<string>;
                data?: Array<{
                  scheme?: string;
                  host?: string;
                  pathPrefix?: string;
                  mimeType?: string;
                }>;
                autoVerify?: boolean;
              };
            }
        >;
        metaData?: Record<string, string>;
        intentFilters?: Array<{
          actions: Array<string>;
          categories?: Array<string>;
          data?: Array<{
            scheme?: string;
            host?: string;
            pathPrefix?: string;
            mimeType?: string;
          }>;
          autoVerify?: boolean;
        }>;
        services?: Array<{
          name: string;
          exported?: boolean;
          permission?: string;
          authorities?: string;
          foregroundServiceType?: string;
          intentFilters?: Array<{
            actions: Array<string>;
            categories?: Array<string>;
            data?: Array<{
              scheme?: string;
              host?: string;
              pathPrefix?: string;
              mimeType?: string;
            }>;
            autoVerify?: boolean;
          }>;
          metaData?: Record<string, string>;
        }>;
        receivers?: Array<{
          name: string;
          exported?: boolean;
          permission?: string;
          authorities?: string;
          foregroundServiceType?: string;
          intentFilters?: Array<{
            actions: Array<string>;
            categories?: Array<string>;
            data?: Array<{
              scheme?: string;
              host?: string;
              pathPrefix?: string;
              mimeType?: string;
            }>;
            autoVerify?: boolean;
          }>;
          metaData?: Record<string, string>;
        }>;
        providers?: Array<{
          name: string;
          exported?: boolean;
          permission?: string;
          authorities?: string;
          foregroundServiceType?: string;
          intentFilters?: Array<{
            actions: Array<string>;
            categories?: Array<string>;
            data?: Array<{
              scheme?: string;
              host?: string;
              pathPrefix?: string;
              mimeType?: string;
            }>;
            autoVerify?: boolean;
          }>;
          metaData?: Record<string, string>;
        }>;
      };
      dependencies?: Array<string>;
      plugins?: Array<{ id: string; version?: string }>;
      compose?: boolean;
      proguard?: Array<string>;
      resources?: Array<string>;
      blockedPermissions?: Array<string>;
    };
  };
  permissions?: Record<string, string | Record<string, string>>;
  capabilities?: { include?: Array<string>; exclude?: Array<string> };
  hooks?: {
    ios?: (project: IosProject) => void;
    android?: (project: AndroidProject) => void;
  };
};
```

<!-- end generated -->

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

### IosProject

`hooks.ios` receives the XcodeGen spec before the build writes it.

<!-- generated: vite-IosProject -->

```ts
export type IosProject = {
  name: string;
  options: Record<string, PlistValue>;
  packages: Record<string, Record<string, string>>;
  targets: Record<
    string,
    {
      type: string;
      platform: string;
      sources: Array<
        string | { path: string; type?: string; buildPhase?: string }
      >;
      dependencies: Array<Record<string, string | boolean>>;
      info: { path: string; properties: Record<string, PlistValue> };
      entitlements?: { path: string; properties: Record<string, PlistValue> };
      settings: { base: Record<string, string> };
    }
  >;
};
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

### PlistValue

A value that a property list can hold, for `Info.plist` keys and entitlements.

<!-- generated: vite-PlistValue -->

```ts
export type PlistValue =
  | string
  | number
  | boolean
  | Array<PlistValue>
  | { [key: string]: PlistValue };
```

<!-- end generated -->
