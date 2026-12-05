import type { Logger, Plugin } from "vite";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { build } from "vite";
import type { IconsOptions } from "./icons/types.ts";
import type { Platform } from "./platform.ts";
import type { PrerenderOptions } from "./prerender.ts";
import {
  assembleHermes,
  asyncGeneratorLowering,
  bytecodeFile,
  compileBytecode,
  compileModule,
  intlPolyfills,
  vFlagCheck,
} from "./hermes.ts";
import {
  iconContext,
  iconProblems,
  iconRegistry,
  iconScanner,
  iconsModule,
  iconTypes,
  includedUses,
} from "./icons/resolve.ts";
import { materialSymbols, sf } from "./icons/sets.ts";
import { annotate } from "./locations.ts";
import {
  bootstrapName,
  createNativeChannel,
  devtoolsBridgePlugin,
  nativeEnvironment,
  nativeEnvironmentOptions,
  networkHost,
  serveNative,
  sharedModulesPlugin,
} from "./native-environment.ts";
import { syncNativeTypes } from "./native-types.ts";
import { checkPlatformElements, platformPlugin } from "./platform.ts";
import { prerender } from "./prerender.ts";
import {
  appAliases,
  loadLibrary,
  routesModule,
  routesModuleId,
  routesWatchPaths,
  syncRoutes,
} from "./routes.ts";
import { requireRunes } from "./runes-mode.ts";
import { formatSnapshot } from "./snapshot.ts";
import { fixSvelte } from "./svelte-fixes.ts";
import { styles } from "./tailwind/styles.ts";
import { keepRootWatched, watchOutside } from "./tailwind/watch.ts";

function appFolders(root: string, outFile: string): Array<string> {
  let folder = path.dirname(path.resolve(root, outFile));
  while (folder.startsWith(`${root}${path.sep}`)) {
    const names = existsSync(folder) ? readdirSync(folder) : [];
    if (
      names.some(
        (name) => name.endsWith(".xcodeproj") || name === "project.yml",
      )
    )
      return [folder];
    folder = path.dirname(folder);
  }
  return [];
}

export function snapshotFile(bundle: string): string {
  return `${bundle.slice(0, -".js".length)}.snapshot`;
}

function sibling(name: string): string {
  return path.join(
    import.meta.dirname,
    `${name}${path.extname(import.meta.filename)}`,
  );
}

const iconsId = "virtual:sveltenative/icons";
const intlId = "virtual:sveltenative/intl";

export function svelteNative({
  entry = "src/main.ts",
  outFile,
  swift,
  snapshot = false,
  hermes = false,
  platform = "ios",
  icons,
  devtools = false,
}: {
  entry?: string;
  outFile: string;
  swift?: string | Array<string>;
  snapshot?: boolean | Omit<PrerenderOptions, "maximumVariants">;
  hermes?: boolean;
  platform?: Platform;
  icons?: IconsOptions;
  devtools?: boolean;
}): Array<Plugin> {
  if (!outFile.endsWith(".js")) {
    throw new Error(
      `svelteNative(): outFile must be the path of a .js file, such as "ios/MyApp/Resources/app.js", not "${outFile}".`,
    );
  }
  const slash = outFile.lastIndexOf("/");
  const name = outFile.slice(slash + 1);
  let root = process.cwd();
  let entryId = "";
  let isSourceless = false;
  let isDevelopment = false;
  let isTest = false;
  const version = String(Date.now());
  const source = (): string => path.resolve(root, path.dirname(entry));
  const native = createNativeChannel(() => path.resolve(root, outFile));
  const swiftFolders = (): Array<string> =>
    swift == null
      ? appFolders(root, outFile)
      : [swift].flat().map((folder) => path.resolve(root, folder));
  const iconOptions: IconsOptions = icons ?? {
    sets: [sf(), materialSymbols()],
    default: { [platform]: platform === "ios" ? "sf" : "material-symbols" },
  };
  const iconSets = iconContext(iconOptions);
  let scanner: ReturnType<typeof iconScanner> | undefined;
  const scan = (): ReturnType<typeof iconScanner> =>
    (scanner ??= iconScanner(source(), root));
  const iconsTable = (): { code: string; problems: Array<string> } => {
    const uses = [...scan().uses(), ...includedUses(iconOptions.include ?? [])];
    return {
      code: iconsModule(
        iconRegistry(iconSets, uses, iconOptions.include ?? [], platform),
        platform,
      ),
      problems: iconProblems(iconSets, uses),
    };
  };
  const reported = { warnings: "" };
  const syncTypes = (logger?: Logger): Array<string> => {
    syncRoutes(root, source());
    const types = path.join(root, ".sveltenative", "types");
    mkdirSync(types, { recursive: true });
    writeFileSync(
      path.join(types, "icons.d.ts"),
      iconTypes(iconSets, iconOptions.include ?? []),
    );
    const folders = swiftFolders();
    const warnings = folders.length === 0 ? [] : syncNativeTypes(root, folders);
    const text = warnings.join("\n");
    if (logger != null && text !== "" && text !== reported.warnings)
      logger.warn(`svelteNative(): ${text}`);
    reported.warnings = text;
    return warnings;
  };
  let logger: Logger | undefined;
  const listing = (): string =>
    path.join(path.dirname(path.resolve(root, outFile)), "dev-server.json");
  const plugin: Plugin = {
    name: "sveltenative",
    api: {
      sync: () => syncTypes(),
      outFile: () => path.resolve(root, outFile),
    },
    config: (user, { command, mode }) => {
      isTest = mode === "test";
      isDevelopment =
        isTest || mode === "development" || user.build?.watch != null;
      isSourceless = !isDevelopment && user.build?.sourcemap == null;
      const isHot =
        !isTest &&
        command === "serve" &&
        user.server?.hmr !== false &&
        user.server?.middlewareMode !== true;
      return {
        ...(isHot && {
          environments: {
            [nativeEnvironment]: nativeEnvironmentOptions({
              channel: native.channel,
              root: path.resolve(user.root ?? root),
              entry,
              optimizeDeps: user.optimizeDeps,
            }),
          },
        }),
        publicDir: false,
        resolve: {
          alias: [
            ...appAliases,
            {
              find: /^svelte-sonner$/,
              replacement: "@sveltenative/core/sonner",
            },
            {
              find: /^mode-watcher$/,
              replacement: "@sveltenative/core/mode-watcher",
            },
          ],
          ...(isTest && { conditions: ["svelte-custom-renderer", "browser"] }),
        },
        define: {
          __SVELTENATIVE_DEV__: JSON.stringify(isDevelopment),
          __SVELTENATIVE_HERMES__: JSON.stringify(hermes),
          __SVELTENATIVE_VERSION__: JSON.stringify(version),
          ...(!isTest && {
            "process.env.NODE_ENV": JSON.stringify(
              isDevelopment ? "development" : "production",
            ),
          }),
        },
        ...(isTest && {
          test: {
            environment: sibling("test-environment"),
            setupFiles: [sibling("test-setup")],
          },
        }),
        build: {
          target: "es2023",
          outDir: slash === -1 ? "." : outFile.slice(0, slash),
          emptyOutDir: false,
          minify: user.build?.minify ?? !isDevelopment,
          sourcemap: user.build?.sourcemap ?? (isDevelopment || "hidden"),
          lib: {
            entry,
            formats: ["iife"],
            name: "SvelteApp",
            fileName: () => name,
          },
        },
      };
    },
    configEnvironment(name, options) {
      if (name !== nativeEnvironment) return;
      const optimizer = (options.optimizeDeps ??= {});
      const rolldown = (optimizer.rolldownOptions ??= {});
      const plugins = Array.isArray(rolldown.plugins) ? rolldown.plugins : [];
      rolldown.plugins = [
        { name: "sveltenative:libraries", load: loadLibrary },
        ...plugins,
      ];
    },
    transform: {
      order: "pre",
      handler(code, id) {
        if (id.split("?", 1)[0] === entryId) {
          const inspector =
            devtools && !isTest
              ? `import { installDevtools } from ${JSON.stringify(sibling("devtools/app"))};\nif (typeof __nativeInspect === "function") installDevtools();\n`
              : "";
          return {
            code: `${hermes && !isTest ? `import "${intlId}";\n` : ""}import "@sveltenative/core/renderer";\n${inspector}import "${iconsId}";\n${code}`,
            map: null,
          };
        }
        if (id.endsWith(".svelte")) {
          checkPlatformElements(code, id, platform);
          return annotate(code, id, root, {
            stamps: isDevelopment && !id.includes("/node_modules/"),
          });
        }
        return fixSvelte(code, id);
      },
    },
    generateBundle(_options, bundle) {
      if (!isSourceless) return;
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !file.fileName.endsWith(".map")) continue;
        const map = JSON.parse(String(file.source)) as Record<string, unknown>;
        delete map.sourcesContent;
        file.source = JSON.stringify(map);
      }
    },
    async writeBundle(_options, bundle) {
      if (isTest) return;
      const chunk = bundle[name];
      const output = path.resolve(root, outFile);
      const bytecode = bytecodeFile(output);
      if (hermes) {
        compileBytecode(root, output);
      } else {
        rmSync(bytecode, { force: true });
        rmSync(`${bytecode}.map`, { force: true });
      }
      const file = snapshotFile(output);
      rmSync(file, { force: true });
      if (snapshot === false || isDevelopment || chunk?.type !== "chunk")
        return;
      const result = await prerender(
        chunk.code,
        snapshot === true ? {} : snapshot,
      );
      for (const warning of result.warnings)
        logger?.warn(`svelteNative(): ${warning}`);
      if (result.snapshot != null)
        writeFileSync(file, formatSnapshot(result.snapshot));
    },
    resolveId: (id) => {
      if (id === iconsId) return `\0${iconsId}`;
      if (id === intlId) return `\0${intlId}`;
      return id === routesModuleId ? `\0${routesModuleId}` : undefined;
    },
    load(id) {
      if (id === `\0${intlId}`) return intlPolyfills();
      if (id === `\0${iconsId}`) {
        const { code, problems } = iconsTable();
        if (problems.length > 0) throw new Error(problems.join("\n"));
        return code;
      }
      if (id !== `\0${routesModuleId}`) return loadLibrary(id);
      if (this.environment.mode === "build") {
        for (const folder of routesWatchPaths(source()))
          this.addWatchFile(folder);
      }
      const code = routesModule(root, source());
      return this.environment.name === nativeEnvironment
        ? `${code}const slot = (globalThis.__sveltenativeRoutes ??= {});\nslot.table = { root, routes, matchers, hooks };\nslot.update?.();\n`
        : code;
    },
    configResolved(config) {
      ({ root, logger } = config);
      requireRunes(config.plugins);
    },
    buildStart() {
      scan().reset();
      syncTypes(logger);
      if (!existsSync(path.resolve(root, entry))) {
        throw new Error(
          `svelteNative(): there's no entry file at ${entry}. Pass the file that calls mountApp, such as svelteNative({ entry: "src/main.ts", outFile }).`,
        );
      }
      entryId = realpathSync(path.resolve(root, entry));
      if (hermes && !isTest) assembleHermes();
      const { command, plugins } = this.environment.config;
      if (
        command === "build" &&
        plugins.every((candidate) => candidate.name !== bootstrapName)
      )
        rmSync(listing(), { force: true });
    },
    async configureServer(server) {
      if (isTest) return;
      keepRootWatched(server.watcher, server.config.root);
      const file = path.resolve(root, outFile);
      const listed = listing();
      const forget = (): void => {
        rmSync(listed, { force: true });
      };
      const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
      const handlers = signals.map((signal) => {
        const handler = (): void => {
          forget();
          if (process.listenerCount(signal) === 0)
            process.kill(process.pid, signal);
        };
        return { signal, handler };
      });
      forget();
      server.httpServer?.once("listening", () => {
        const address = server.httpServer?.address();
        if (address == null || typeof address === "string") return;
        const host = networkHost(server.config.server.host);
        if (host == null) return;
        const scheme = server.config.server.https == null ? "http" : "https";
        const authority = host.includes(":") ? `[${host}]` : host;
        mkdirSync(path.dirname(listed), { recursive: true });
        writeFileSync(
          listed,
          `${JSON.stringify({ url: `${scheme}://${authority}:${String(address.port)}/${name}` })}\n`,
        );
        process.once("exit", forget);
        for (const { signal, handler } of handlers)
          process.once(signal, handler);
      });
      server.httpServer?.once("close", () => {
        forget();
        process.off("exit", forget);
        for (const { signal, handler } of handlers)
          process.off(signal, handler);
      });
      const files = new Map([
        [`/${name}`, { target: file, type: "text/javascript" }],
        [`/${name}.map`, { target: `${file}.map`, type: "application/json" }],
        [
          `/${bytecodeFile(name)}`,
          { target: bytecodeFile(file), type: "application/octet-stream" },
        ],
        [
          `/${bytecodeFile(name)}.map`,
          { target: `${bytecodeFile(file)}.map`, type: "application/json" },
        ],
      ]);
      server.middlewares.use((request, response, next) => {
        const served = files.get(request.url?.split("?", 1)[0] ?? "");
        if (served == null || !existsSync(served.target)) {
          next();
          return;
        }
        const { target, type } = served;
        const { size, mtimeMs } = statSync(target);
        const tag = `"${size}-${Math.round(mtimeMs)}"`;
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("ETag", tag);
        if (request.headers["if-none-match"] === tag) {
          response.statusCode = 304;
          response.end();
          return;
        }
        response.setHeader("Content-Type", type);
        response.end(readFileSync(target));
      });
      const routes = routesWatchPaths(source());
      const folders = swiftFolders();
      const table = (): string => {
        try {
          return routesModule(root, source());
        } catch (error) {
          return String(error);
        }
      };
      let current = table();
      let currentIcons = iconsTable().code;
      watchOutside(server.watcher, server.config.root, [...routes, ...folders]);
      server.watcher.on("all", (_event, file) => {
        if (
          routes.some(
            (watched) =>
              file === watched || file.startsWith(`${watched}${path.sep}`),
          )
        ) {
          syncRoutes(root, source());
          const next = table();
          const graph = server.environments[nativeEnvironment]?.moduleGraph;
          const module = graph?.getModuleById(`\0${routesModuleId}`);
          if (module != null && next !== current) {
            graph?.invalidateModule(module);
            native.channel.reload();
          }
          current = next;
        }
        if (
          file.endsWith(".swift") &&
          folders.some((folder) => file.startsWith(`${folder}${path.sep}`))
        )
          syncTypes(server.config.logger);
        if (!file.endsWith(".svelte") || !file.startsWith(source())) return;
        scan().refresh(file);
        const { code, problems } = iconsTable();
        const graph = server.environments[nativeEnvironment]?.moduleGraph;
        const module = graph?.getModuleById(`\0${iconsId}`);
        if (problems.length > 0) {
          server.config.logger.error(problems.join("\n"));
        } else {
          if (module != null && code !== currentIcons) {
            graph?.invalidateModule(module);
            native.channel.reload();
          }
          currentIcons = code;
        }
      });
      if (Object.hasOwn(server.environments, nativeEnvironment)) {
        serveNative({
          server,
          native,
          entry: path.resolve(root, entry),
          outFile: path.resolve(root, outFile),
          compile: hermes
            ? async (source) => compileModule(root, source)
            : undefined,
        });
        return;
      }
      const { inlineConfig } = server.config;
      const watcher = await build({
        ...inlineConfig,
        mode: "development",
        server: undefined,
        build: { ...inlineConfig.build, watch: {} },
      });
      server.httpServer?.once("close", () => {
        if ("close" in watcher) void watcher.close();
      });
    },
  };
  return [
    plugin,
    ...(hermes ? [asyncGeneratorLowering(), vFlagCheck()] : []),
    platformPlugin(platform),
    ...styles(),
    sharedModulesPlugin(),
    devtoolsBridgePlugin(),
  ];
}
