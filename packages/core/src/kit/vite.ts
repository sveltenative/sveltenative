import type { CompileOptions } from "svelte/compiler";
import type { Plugin, PluginOption } from "vite";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { AppOptions } from "#plugins";
import type { IntlOptions } from "#vite-intl";
import { nativePlugins, scoped } from "#plugins";
import { INTL_MODULE } from "#vite-intl";

export type KitConfig = Record<string, unknown> & {
  appDir?: string;
  files?: { src?: string; appTemplate?: string };
  paths?: { base?: string; assets?: string };
  version?: { name?: string };
  outDir?: string;
  preprocess?: unknown;
  compilerOptions?: CompileOptions;
};

type Attributes = Record<string, string>;
export type Template = {
  html: Attributes;
  body: Attributes;
  target: { tag: string; attributes: Attributes } | null;
};

const ENTRY = "virtual:sveltenative/kit-entry";
const TAG = /<(\/?)([a-z][\w-]*)((?:[\s/][^>]*)?)>/gi;
const ATTRIBUTE =
  /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);
const KIT_GLOBAL = /\bglobalThis\.__sveltekit_\w+/g;
const RESOLVED_ENTRY = `\0${ENTRY}`;
const EXT = path.extname(import.meta.filename);
const DOM = fileURLToPath(new URL(`../dom/index${EXT}`, import.meta.url));
const GLOBALS = fileURLToPath(new URL(`../web/globals${EXT}`, import.meta.url));
const START = fileURLToPath(new URL(`start${EXT}`, import.meta.url));
const GUARDS = new Set([
  "vite-plugin-sveltekit-guard",
  "vite-plugin-sveltekit-remote-guard",
]);

function attributesOf(source: string): Attributes {
  const found: Attributes = {};
  for (const [, name = "", double, single, bare] of source.matchAll(
    ATTRIBUTE,
  )) {
    const value = double ?? single ?? bare ?? "";
    if (!value.includes("%sveltekit.")) found[name.toLowerCase()] = value;
  }
  return found;
}

export function templateOf(source: string): Template {
  const placeholder = source.indexOf("%sveltekit.body%");
  const template: Template = { html: {}, body: {}, target: null };
  const open: Array<{ tag: string; attributes: Attributes }> = [];
  for (const match of source.matchAll(TAG)) {
    const [, closing, name = "", rest = ""] = match;
    const tag = name.toLowerCase();
    if (closing !== "") {
      const index = open.findLastIndex((item) => item.tag === tag);
      if (index !== -1 && match.index < placeholder) open.splice(index);
      continue;
    }
    const attributes = attributesOf(rest.replace(/\/$/, ""));
    if (tag === "html" || tag === "body") template[tag] = attributes;
    if (match.index < placeholder && !VOID.has(tag) && !rest.endsWith("/"))
      open.push({ tag, attributes });
  }
  const target = open.at(-1);
  if (target != null && target.tag !== "body" && target.tag !== "html")
    template.target = target;
  return template;
}

function entryPlugin(kitRoot: string, config: KitConfig): Plugin {
  let generated = "";
  let prerendered = "";
  let appTemplate = "";
  let isBuild = false;
  return {
    name: "sveltenative:kit-entry",
    configResolved(resolved) {
      isBuild = resolved.command === "build";
      const outDir = path.resolve(
        resolved.root,
        config.outDir ?? ".svelte-kit",
      );
      generated = path.join(outDir, "generated");
      prerendered = path.join(outDir, "output", "prerendered", "dependencies");
      appTemplate = path.resolve(
        resolved.root,
        config.files?.appTemplate ??
          path.join(config.files?.src ?? "src", "app.html"),
      );
    },
    resolveId(id) {
      return id === ENTRY ? RESOLVED_ENTRY : null;
    },
    writeBundle({ dir }) {
      if (dir != null && existsSync(prerendered))
        cpSync(prerendered, dir, { recursive: true });
    },
    transform(code, id) {
      if (
        !id.startsWith(generated) ||
        !code.includes("globalThis.__sveltekit_")
      )
        return null;
      return {
        code: code.replaceAll(KIT_GLOBAL, "globalThis.__sveltenative_kit"),
        map: null,
      };
    },
    load(id) {
      if (id !== RESOLVED_ENTRY) return null;
      this.addWatchFile(appTemplate);
      const app = isBuild
        ? path.join(generated, "build", "client-optimized", "app.js")
        : path.join(generated, "dev", "client", "app.js");
      const payload = {
        base: config.paths?.base ?? "",
        assets: config.paths?.assets ?? "",
        version: config.version?.name ?? "",
        appDir: config.appDir ?? "_app",
        template: templateOf(readFileSync(appTemplate, "utf8")),
      };
      return [
        isBuild
          ? `import ${JSON.stringify(GLOBALS)};`
          : 'import "/@vite/client";',
        `import ${JSON.stringify(INTL_MODULE)};`,
        `import ${JSON.stringify(DOM)};`,
        `import { init, start } from ${JSON.stringify(path.join(kitRoot, "src/runtime/client/entry.js"))};`,
        `import { startKit } from ${JSON.stringify(START)};`,
        `void startKit(init, start, () => import(${JSON.stringify(app)}), () => import(${JSON.stringify(path.join(kitRoot, "src/runtime/client/client.js"))}), ${JSON.stringify(payload)});`,
      ].join("\n");
    },
  };
}

function flatten(options: Array<PluginOption>): Array<Plugin> {
  const plugins: Array<Plugin> = [];
  for (const option of options) {
    if (Array.isArray(option)) plugins.push(...flatten(option));
    else if (option != null && option !== false && !(option instanceof Promise))
      plugins.push(option);
  }
  return plugins;
}

export async function kitPlugins(
  config: KitConfig,
  { ui, intl, app }: { ui: boolean; intl: IntlOptions; app: AppOptions },
): Promise<Array<Plugin>> {
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const kitRoot = path.dirname(require.resolve("@sveltejs/kit/package.json"));
  const { sveltekit } = (await import(
    pathToFileURL(path.join(kitRoot, "src/exports/vite/index.js")).href
  )) as { sveltekit: (config: KitConfig) => Promise<Array<PluginOption>> };
  const plugins = flatten(await sveltekit(config));
  const isGuard = (plugin: Plugin): boolean => GUARDS.has(plugin.name);
  return nativePlugins({
    ui,
    intl,
    app,
    entry: ENTRY,
    web: scoped(
      plugins.filter((plugin) => !isGuard(plugin)),
      "web",
    ),
    svelteOptions: {
      configFile: false,
      ...(config.preprocess != null && { preprocess: config.preprocess }),
      ...(config.compilerOptions != null && {
        compilerOptions: config.compilerOptions,
      }),
    },
    kit: {
      plugins: [
        ...plugins.filter((plugin) => isGuard(plugin)),
        ...scoped([entryPlugin(kitRoot, config)], "native"),
      ],
      define: {
        __SVELTEKIT_PAYLOAD__: "globalThis.__sveltenative_kit",
        __SVELTEKIT_APP_VERSION_CHECKS_ENABLED__: "false",
        __SVELTEKIT_APP_VERSION_POLL_INTERVAL__: "0",
        __SVELTEKIT_HAS_SERVER_LOAD__: "true",
        __SVELTEKIT_HAS_UNIVERSAL_LOAD__: "true",
      },
    },
  });
}
