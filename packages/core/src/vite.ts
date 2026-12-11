import type { Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import type { KitOptions } from "./kit/vite.ts";
import type { AppConfig } from "./native/config.ts";
import type { AppOptions } from "./plugins.ts";
import type { IntlOptions } from "./vite-intl.ts";
import { nativePlugins, scoped } from "./plugins.ts";

async function kitMode(
  kit: KitOptions,
  options: {
    ui: boolean;
    intl: IntlOptions;
    app: AppOptions;
    config: AppConfig;
  },
): Promise<Array<Plugin>> {
  const { kitPlugins } = await import("./kit/vite.ts");
  return kitPlugins(kit, options);
}

type SvelteNativeOptions = AppConfig & {
  ui?: boolean;
  intl?: IntlOptions;
  app?: AppOptions;
};

export function sveltenative(
  options?: SvelteNativeOptions & {
    entry?: string;
    svelte?: Parameters<typeof svelte>[0];
    kit?: never;
  },
): Array<Plugin>;
export function sveltenative(
  options: SvelteNativeOptions & {
    kit: KitOptions;
    entry?: never;
    svelte?: never;
  },
): Promise<Array<Plugin>>;
export function sveltenative({
  entry,
  svelte: svelteOptions,
  kit,
  ui = true,
  intl = {},
  app = {},
  ...config
}: SvelteNativeOptions & {
  entry?: string;
  svelte?: Parameters<typeof svelte>[0];
  kit?: KitOptions;
} = {}): Array<Plugin> | Promise<Array<Plugin>> {
  if (kit != null) {
    if (svelteOptions != null || entry != null)
      throw new Error(
        "sveltenative() takes `svelte` and `entry` only without `kit`; in a SvelteKit app, pass `preprocess` and `compilerOptions` inside `kit`, as you would to sveltekit()",
      );
    return kitMode(kit, { ui, intl, app, config });
  }
  entry ??= "/src/main.ts";
  svelteOptions ??= {};
  return nativePlugins({
    entry,
    web: scoped(svelte(svelteOptions), "client"),
    svelteOptions,
    ui,
    intl,
    app,
    config,
  });
}

export { type KitOptions } from "./kit/vite.ts";
export type {
  AndroidProject,
  AppConfig,
  IosProject,
  PlistValue,
} from "./native/config.ts";
export { type AppOptions } from "./plugins.ts";
export { type IntlOptions } from "./vite-intl.ts";
