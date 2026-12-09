import type { ServerResponse } from "node:http";
import type { Logger, Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { Features, transform } from "lightningcss";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  build,
  DevEnvironment,
  parseSync,
  transformWithOxc,
  Visitor,
} from "vite";
import { rewriteBindings } from "./bind.ts";
import { unsupportedCss } from "./css-support.ts";
import { Hub } from "./dev/hub.ts";
import { CLIENT_PATH } from "./dev/protocol.ts";

type Environment = "client" | "native";
type Compiled = {
  code: string;
  meta?: { svelte?: { css?: { code?: string } | null } };
};
type Handler = (this: unknown, ...args: Array<unknown>) => unknown;

const NATIVE = "native";
const TARGET = "es2017";
const RENDERER = fileURLToPath(new URL("renderer.ts", import.meta.url));
const DRIVER = fileURLToPath(new URL("dev/driver.ts", import.meta.url));
const DEV_CLIENT = fileURLToPath(new URL("dev/client.ts", import.meta.url));
const GLOBALS = fileURLToPath(new URL("web/globals.ts", import.meta.url));
const VIRTUAL_CSS = /import\s+"[^"]+\?svelte&type=style&lang\.css";?/;
const NO_IMPORT =
  "var __sveltenative_import = (id) => Promise.reject(new Error('dynamic import is not supported: ' + id));";
const UNSUPPORTED =
  "{declaration} is not supported on iOS and Android yet, so the native app ignores it, while the web build still applies it.";
const SCRIPT = /\.(?:[cm]?[jt]s|svelte)(?:$|\?)/;
const NATIVE_CONDITIONS = [
  "sveltenative",
  "svelte-custom-renderer",
  "svelte",
  "module",
  "import",
  "development|production",
  "default",
];

export function lowerCss(code: string, filename: string): string {
  const result = transform({
    filename,
    code: new TextEncoder().encode(code),
    include: Features.Nesting | Features.MediaQueries,
    minify: false,
  });
  return new TextDecoder().decode(result.code);
}

function inlineStyles(plugin: Plugin): void {
  const hook = plugin.transform;
  if (
    hook == null ||
    typeof hook === "function" ||
    plugin.name !== "vite-plugin-svelte:compile"
  )
    return;
  const original = hook.handler as Handler;
  const handler: Handler = async function handler(
    this: unknown,
    ...args: Array<unknown>
  ) {
    const result = (await original.apply(this, args)) as
      | Compiled
      | null
      | undefined;
    const match = result == null ? null : VIRTUAL_CSS.exec(result.code);
    if (result == null || match == null) return result;
    const css = lowerCss(result.meta?.svelte?.css?.code ?? "", String(args[1]));
    const style = [
      `import { addStyle as __sn_add, removeStyle as __sn_remove } from ${JSON.stringify(RENDERER)};`,
      `const __sn_sheet = __sn_add(${JSON.stringify(css)});`,
      "if (import.meta.hot) import.meta.hot.dispose(() => __sn_remove(__sn_sheet));",
    ].join(" ");
    return {
      ...result,
      code:
        result.code.slice(0, match.index) +
        style +
        result.code.slice(match.index + match[0].length),
    };
  };
  hook.handler = handler as typeof hook.handler;
}

type Applies = ReturnType<NonNullable<Plugin["applyToEnvironment"]>>;

function scoped(
  plugins: Array<Plugin>,
  environment: Environment,
): Array<Plugin> {
  return plugins.map((plugin) => ({
    ...plugin,
    applyToEnvironment(env): Applies {
      const isMatch =
        env.config.mode === "test"
          ? environment === NATIVE
          : env.name === environment;
      if (!isMatch) return false;
      return plugin.applyToEnvironment?.(env) ?? true;
    },
  }));
}

function lowerSyntax(): Plugin {
  return {
    name: "sveltenative:lower",
    apply: "serve",
    enforce: "post",
    async transform(code, id) {
      if (!SCRIPT.test(id)) return null;
      const result = await transformWithOxc(
        code,
        `${id.split("?", 1)[0] ?? id}.js`,
        { target: TARGET, lang: "js", sourcemap: true },
      );
      return result.map == null
        ? { code: result.code }
        : { code: result.code, map: result.map };
    },
  };
}

function nativeSource(entry: string): Plugin {
  let entryFile = "";
  let isBuild = false;
  return {
    name: "sveltenative:native-source",
    enforce: "pre",
    configResolved(config) {
      entryFile = path.join(config.root, entry);
      isBuild = config.command === "build";
    },
    transform(code, id) {
      const file = id.split("?", 1)[0] ?? id;
      if (file.endsWith(".svelte")) {
        for (const { declaration, start } of unsupportedCss(code, file))
          this.warn(
            UNSUPPORTED.replaceAll("{declaration}", () => declaration),
            start,
          );
        return rewriteBindings(code, file);
      }
      if (isBuild && file === entryFile)
        return {
          code: `import ${JSON.stringify(GLOBALS)};\n${code}`,
          map: null,
        };
      return null;
    },
  };
}

function withoutDynamicImports(code: string): string {
  const starts: Array<number> = [];
  new Visitor({
    ImportExpression(node) {
      starts.push(node.start);
    },
  }).visit(parseSync("client.js", code).program);
  const descending = starts.toSorted((a, b) => b - a);
  let out = code;
  for (const start of descending)
    out = `${out.slice(0, start)}__sveltenative_import${out.slice(start + "import".length)}`;
  return out;
}

async function buildDevClient(): Promise<string> {
  const output = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      target: TARGET,
      minify: false,
      rolldownOptions: {
        input: DEV_CLIENT,
        output: { format: "iife", codeSplitting: false },
      },
    },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (result == null || !("output" in result))
    throw new Error("the dev client did not build");
  return `${NO_IMPORT}\n${withoutDynamicImports(result.output[0].code)}`;
}

function cached<T>(load: () => Promise<T>): () => Promise<T> {
  let value: Promise<T> | null = null;
  return async () => {
    value ??= load();
    try {
      return await value;
    } catch (error) {
      value = null;
      throw error;
    }
  };
}

const devClient = cached(buildDevClient);

async function serveDevClient(
  response: ServerResponse,
  next: (error: unknown) => void,
): Promise<void> {
  try {
    const code = await devClient();
    response.setHeader("content-type", "text/javascript");
    response.end(code);
  } catch (error) {
    next(error);
  }
}

function native(entry: string): Plugin {
  let logger: Logger | null = null;
  const hub = new Hub(
    () => ({ channel: "start", entry, driver: `/@fs${DRIVER}` }),
    () => {
      if (logger == null) throw new Error("the dev server has not started");
      return logger;
    },
  );
  return {
    name: "sveltenative:native",
    config(_, env) {
      if (env.mode === "test")
        return {
          resolve: { conditions: NATIVE_CONDITIONS },
          ssr: { resolve: { conditions: [...NATIVE_CONDITIONS, "node"] } },
        };
      return {
        builder: {
          async buildApp(builder) {
            for (const name of ["client", NATIVE]) {
              const environment = builder.environments[name];
              if (environment != null) await builder.build(environment);
            }
          },
        },
        environments: {
          client: { build: { outDir: "dist/web" } },
          [NATIVE]: {
            consumer: "server",
            resolve: { conditions: NATIVE_CONDITIONS, noExternal: true },
            optimizeDeps: { noDiscovery: true, include: [] },
            define: {
              "process.env.NODE_ENV": JSON.stringify(
                env.command === "build" ? "production" : "development",
              ),
            },
            dev: {
              createEnvironment: (name, config) =>
                new DevEnvironment(name, config, {
                  hot: true,
                  transport: hub.channel,
                }),
            },
            build: {
              outDir: "dist/native",
              target: TARGET,
              emptyOutDir: true,
              copyPublicDir: false,
              minify: true,
              rolldownOptions: {
                input: entry.replace(/^\//, ""),
                output: {
                  format: "iife",
                  entryFileNames: "main.js",
                  codeSplitting: false,
                },
              },
            },
          },
        },
      };
    },
    configureServer(server) {
      logger = server.config.logger;
      if (server.httpServer != null) hub.attach(server.httpServer);
      server.middlewares.use(CLIENT_PATH, (_, response, next) => {
        void serveDevClient(response, next);
      });
    },
  };
}

export function sveltenative({
  entry = "/src/main.ts",
}: { entry?: string } = {}): Array<Plugin> {
  let isServe = false;
  const nativeSvelte = svelte({
    compilerOptions: {
      experimental: { customRenderer: "@sveltenative/core/renderer" },
    },
    dynamicCompileOptions: () => ({ generate: "client", hmr: isServe }),
  });
  for (const plugin of nativeSvelte) inlineStyles(plugin);
  return [
    {
      name: "sveltenative:command",
      config(_, env) {
        isServe = env.command === "serve" && env.mode !== "test";
      },
    },
    ...scoped(svelte(), "client"),
    ...scoped([nativeSource(entry), ...nativeSvelte, lowerSyntax()], NATIVE),
    native(entry),
  ];
}
