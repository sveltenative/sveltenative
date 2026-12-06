import type { FSWatcher, Plugin, ResolvedConfig, Rolldown } from "vite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BuildResult } from "./build.ts";
import type { LoweredMarkup, Subjects } from "./lower.ts";
import { watchOutside } from "./watch.ts";

export type TailwindOptions = {
  css: string;
  sources?: Array<string>;
  fonts?: Record<string, string>;
  ignore?: Array<string>;
  strict?: boolean;
  tokens?: { ts?: string; swift?: string };
};

const ID = "virtual:sveltenative/tailwind";
const RESOLVED_ID = `\0${ID}`;

function writeChanged(file: string, text: string): void {
  if (existsSync(file) && readFileSync(file, "utf8") === text) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function classCheck(
  {
    css,
    sources = ["src"],
    fonts = {},
    ignore = [],
    strict = false,
    tokens,
  }: TailwindOptions,
  appRoot?: () => string,
): {
  configResolved: (config: ResolvedConfig) => void;
  configureServer: (server: { watcher: FSWatcher }) => void;
  build: () => Promise<BuildResult>;
  load: (context: Rolldown.PluginContext) => Promise<BuildResult>;
  watches: (file: string) => boolean;
  isStylesheet: (file: string) => boolean;
} {
  let root = "";
  let base = "";
  let watched: Array<string> = [];
  let watcher: FSWatcher | null = null;
  const build = async (): Promise<BuildResult> => {
    const { buildClassTable } = await import("./build.ts");
    const result = await buildClassTable({
      root: base,
      css,
      sources,
      fonts,
      ignore,
      tokens: tokens != null,
    });
    if (tokens?.ts != null || tokens?.swift != null) {
      const { swiftOf, typescriptOf } = await import("./tokens.ts");
      if (tokens.ts != null)
        writeChanged(
          path.resolve(base, tokens.ts),
          typescriptOf(result.tokens),
        );
      if (tokens.swift != null)
        writeChanged(
          path.resolve(base, tokens.swift),
          swiftOf(result.tokens, path.basename(tokens.swift, ".swift")),
        );
    }
    return result;
  };
  return {
    configResolved(config) {
      ({ root } = config);
      base = appRoot?.() ?? root;
    },
    configureServer(server) {
      ({ watcher } = server);
    },
    build,
    async load(context) {
      const result = await build();
      const { warnings, files } = result;
      if (context.environment.mode !== "dev")
        for (const file of files) context.addWatchFile(file);
      else if (watcher != null) watchOutside(watcher, root, files);
      if (strict && warnings.length > 0)
        context.error(
          `Strict mode doesn't allow these classes:\n${warnings.join("\n")}`,
        );
      for (const warning of warnings) context.warn(warning);
      watched = files;
      return result;
    },
    watches: (file) =>
      watched.some(
        (watch) => file === watch || file.startsWith(`${watch}${path.sep}`),
      ),
    isStylesheet: (file) => file === path.resolve(base, css),
  };
}

export function tailwindCheck(
  options: TailwindOptions,
  appRoot: () => string,
): Plugin {
  const check = classCheck({ ...options, tokens: undefined }, appRoot);
  return {
    name: "sveltenative:tailwind",
    configResolved: check.configResolved,
    configureServer: check.configureServer,
    resolveId(source) {
      return source === ID ? RESOLVED_ID : null;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      if (this.environment.config.consumer === "client") await check.load(this);
      return "import.meta.hot?.accept();\n";
    },
    hotUpdate({ file, modules }) {
      const { config, moduleGraph } = this.environment;
      const module = moduleGraph.getModuleById(RESOLVED_ID);
      if (
        module == null ||
        config.consumer !== "client" ||
        !check.watches(file)
      )
        return;
      moduleGraph.invalidateModule(module);
      return [module, ...modules.filter((other) => other !== module)];
    },
  };
}

export function tailwind(options: TailwindOptions): Plugin {
  const check = classCheck(options);
  let isProduction = false;
  let lowering: Promise<{ result: BuildResult; globals: Subjects }> | null =
    null;
  const scan = async (): Promise<{
    result: BuildResult;
    globals: Subjects;
  }> => {
    const { globalSubjects } = await import("./lower.ts");
    const result = await check.build();
    const globals: Subjects = [];
    for (const file of result.files)
      if (file.endsWith(".svelte"))
        globals.push(...globalSubjects(readFileSync(file, "utf8")));
    return { result, globals };
  };
  const lower = async (
    code: string,
    id: string,
  ): Promise<LoweredMarkup | null> => {
    const { lowerMarkup } = await import("./lower.ts");
    lowering ??= scan();
    const { result, globals } = await lowering;
    return lowerMarkup(code, result.table, id, globals, isProduction);
  };
  return {
    name: "sveltenative:tailwind",
    enforce: "pre",
    api: {
      sync: async () => {
        await check.build();
      },
    },
    configResolved(config) {
      ({ isProduction } = config);
      check.configResolved(config);
    },
    configureServer: check.configureServer,
    resolveId(source) {
      return source === ID ? RESOLVED_ID : null;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      const { table } = await check.load(this);
      return `import { registerClasses } from "@sveltenative/core/renderer";\nregisterClasses(${JSON.stringify(table)});\nimport.meta.hot?.accept();\n`;
    },
    hotUpdate({ file, modules }) {
      lowering = null;
      const { moduleGraph } = this.environment;
      const module = moduleGraph.getModuleById(RESOLVED_ID);
      if (module == null || !check.watches(file)) return;
      moduleGraph.invalidateModule(module);
      if (check.isStylesheet(file)) {
        this.environment.hot.send({ type: "full-reload" });
        return [];
      }
      return [module, ...modules.filter((other) => other !== module)];
    },
    async transform(code, id) {
      if (id.includes("\0")) return null;
      if (id.endsWith(".svelte"))
        return code.includes("<div") ? lower(code, id) : null;
      if (!/\bimport\s*\{[^}]*\bmountApp\b[^}]*\}\s*from\b/.test(code))
        return null;
      return { code: `import "${ID}";\n${code}`, map: null };
    },
  };
}
