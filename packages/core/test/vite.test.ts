import type { ConfigPluginContext, Plugin, UserConfig } from "vite";
import { fileURLToPath } from "node:url";
import { createBuilder, createServer } from "vite";
import { expect, it } from "vitest";
import type { WorkerFiles } from "#vite-workers";
import { lowerAsyncGenerators, lowerUnicodeSets, scoped } from "#plugins";
import { templateOf } from "#template";
import { sveltenative } from "#vite";
import { emitWorkers, workerPlugins, workerRuntime } from "#vite-workers";

it.each([
  [
    "inline options",
    "fixtures/inline",
    {
      preprocess: {
        markup: ({ content }: { content: string }) => ({
          code: content.replaceAll("%greeting%", "preprocessed"),
        }),
      },
      compilerOptions: { discloseVersion: false },
    },
  ],
  ["svelte.config.js", "fixtures/configured", undefined],
])(
  "compiles web and native components with the preprocessors and compiler options of %s",
  async (_, root, options) => {
    const server = await createServer({
      root: fileURLToPath(new URL(root, import.meta.url)),
      configFile: false,
      logLevel: "silent",
      plugins: [sveltenative({ svelte: options })],
      server: { middlewareMode: true, hmr: false, ws: false },
    });
    try {
      const compile = async (environment: string): Promise<string> => {
        const result =
          await server.environments[environment]?.transformRequest(
            "/src/App.svelte",
          );
        return result?.code ?? "";
      };
      for (const code of [await compile("client"), await compile("native")]) {
        expect(code).toContain("preprocessed");
        expect(code).not.toContain("%greeting%");
        expect(code).not.toContain("disclose-version");
      }
    } finally {
      await server.close();
    }
  },
);

it("runs a scoped plugin's environment config hook only for its environment", async () => {
  const seen: Array<string> = [];
  const plugin: Plugin = {
    name: "probe",
    configEnvironment(name) {
      seen.push(name);
      return { define: { probe: "1" } };
    },
  };
  const env = { command: "serve" as const, mode: "development" };
  const context = {} as ConfigPluginContext;
  const [web] = scoped([plugin], "web");
  const [native] = scoped([plugin], "native");
  const call = async (
    target: Plugin | undefined,
    name: string,
  ): Promise<unknown> => {
    const hook = target?.configEnvironment;
    const handler = typeof hook === "function" ? hook : hook?.handler;
    return handler?.call(context, name, {}, env);
  };
  expect(await call(web, "native")).toBeNull();
  expect(await call(web, "client")).toEqual({ define: { probe: "1" } });
  expect(await call(native, "client")).toBeNull();
  expect(await call(native, "native")).toEqual({ define: { probe: "1" } });
  expect(seen).toEqual(["client", "native"]);
});

it("rewrites v-flag regular expressions into u-flag ones with the same matches", () => {
  const source = String.raw`export const nonLatin = /[\p{L}--\p{Script=Latin}]/v; export const plain = /a/g;`;
  const out = lowerUnicodeSets(source) ?? "";
  expect(out).not.toMatch(/\/v;/);
  expect(out).toContain("/a/g;");
  const literal = /\/(.+)\/(u);/.exec(out);
  const lowered = new RegExp(literal?.[1] ?? "", literal?.[2]);
  for (const sample of ["ж", "λ", "a", "ş", "1"])
    expect(lowered.test(sample)).toBe(
      /[\p{L}--\p{Script=Latin}]/v.test(sample),
    );
  expect(lowerUnicodeSets("const a = /x/g;")).toBeNull();
});

it("rejects Svelte options and an entry beside kit", () => {
  for (const options of [{ svelte: {} }, { entry: "/src/index.ts" }])
    expect(() => {
      void sveltenative({ kit: {}, ...options } as Parameters<
        typeof sveltenative
      >[0]);
    }).toThrow(
      "in a SvelteKit app, pass `preprocess` and `compilerOptions` inside `kit`",
    );
});

it("keeps the Kit entry rewrites out of the web client environment", async () => {
  const cwd = process.cwd();
  process.chdir(fileURLToPath(new URL("../../../apps/kit", import.meta.url)));
  try {
    const plugins = await sveltenative({ kit: {} });
    const entry = plugins.find(
      (plugin) => plugin.name === "sveltenative:kit-entry",
    );
    const applies = (name: string): unknown =>
      entry?.applyToEnvironment?.({
        name,
        config: { mode: "development" },
      } as Parameters<NonNullable<Plugin["applyToEnvironment"]>>[0]);
    expect(applies("client")).toBe(false);
    expect(applies("native")).toBe(true);
  } finally {
    process.chdir(cwd);
  }
});

it("stubs Node built-ins in a Kit app's native build, as the web client build does", async () => {
  const cwd = process.cwd();
  const root = fileURLToPath(new URL("../../../apps/kit", import.meta.url));
  process.chdir(root);
  try {
    const plugins = await sveltenative({ kit: {} });
    const native = plugins.find(
      (plugin) => plugin.name === "sveltenative:native",
    );
    const hook = native?.config;
    if (typeof hook !== "function") throw new TypeError("no config hook");
    const config = (await Reflect.apply(hook, {}, [
      { root },
      { command: "build", mode: "production" },
    ])) as UserConfig | null;
    const environment = config?.environments?.native;
    const entry = "\0builtin-entry";
    const builder = await createBuilder({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [
        {
          name: "builtin-entry",
          resolveId: (id) => (id === "builtin-entry" ? entry : null),
          load: (id) =>
            id === entry
              ? 'import { lookup } from "node:dns/promises";\nexport const kind = typeof lookup;'
              : null,
        },
      ],
      environments: {
        native: {
          ...(environment?.consumer != null && {
            consumer: environment.consumer,
          }),
          ...(environment?.resolve != null && { resolve: environment.resolve }),
          build: { write: false, rolldownOptions: { input: "builtin-entry" } },
        },
      },
    });
    const target = builder.environments.native;
    if (target == null) throw new Error("no native environment");
    const output = JSON.stringify(await builder.build(target));
    expect(output).toContain('"__vite-browser-external:node:dns/promises"');
  } finally {
    process.chdir(cwd);
  }
}, 60_000);

it("reads the document attributes and the mount target from the app template", () => {
  expect(
    templateOf(`<!doctype html>
<html lang="en" class='dark'>
  <head>
    <meta charset="utf-8" />
    <link rel="icon" href="%sveltekit.assets%/favicon.png" />
    %sveltekit.head%
  </head>
  <body data-sveltekit-preload-data="hover" hidden>
    <div class="banner"></div>
    <div id="app" style="display: contents">%sveltekit.body%</div>
  </body>
</html>`),
  ).toEqual({
    html: { lang: "en", class: "dark" },
    body: { "data-sveltekit-preload-data": "hover", hidden: "" },
    target: {
      tag: "div",
      attributes: { id: "app", style: "display: contents" },
    },
  });
  expect(
    templateOf(
      '<html><body nonce="%sveltekit.nonce%">%sveltekit.body%</body></html>',
    ),
  ).toEqual({ html: {}, body: {}, target: null });
});

async function shippedFiles(id: string, code: string): Promise<Array<string>> {
  const context: WorkerFiles = {
    assets: new Map(),
    workers: new Set(),
    isRuntimeNeeded: false,
    serve: (file) => file,
  };
  const transform = workerPlugins(context)[1]?.transform;
  if (typeof transform !== "function") throw new TypeError("no transform hook");
  await Reflect.apply(transform, {}, [code, id]);
  const files: Array<string> = [];
  await emitWorkers(
    {
      emitFile: (file) => {
        files.push(file.fileName);
        return file.fileName;
      },
    },
    context,
  );
  return files;
}

it("gives the native document the html and body attributes of index.html", async () => {
  const root = fileURLToPath(new URL("fixtures/document", import.meta.url));
  const plugin = sveltenative().find(
    (candidate) => candidate.name === "sveltenative:native-source",
  );
  const { configResolved, transform } = plugin ?? {};
  if (typeof configResolved !== "function" || typeof transform !== "function")
    throw new TypeError("no native source hooks");
  await Reflect.apply(configResolved, {}, [{ root, command: "serve" }]);
  const result = (await Reflect.apply(transform, { addWatchFile: () => {} }, [
    "export const isReady = true;",
    `${root}/src/main.ts`,
  ])) as { code: string } | null;
  const set: Array<[string, string, string]> = [];
  const element = (tag: string) => ({
    setAttribute: (name: string, value: string): void => {
      set.push([tag, name, value]);
    },
  });
  const statements = (result?.code ?? "")
    .split("\n")
    .filter((line) => line.startsWith("for "))
    .join("\n");
  const run = Reflect.apply(Function, null, [
    "__sveltenative_html",
    "__sveltenative_body",
    statements,
  ]) as (html: object, body: object) => void;
  run(element("html"), element("body"));
  expect(set).toEqual([
    ["html", "lang", "tr"],
    ["html", "dir", "ltr"],
    ["body", "class", "app"],
  ]);
});

it("ships the worker runtime only when app code refers to Worker", async () => {
  const app = fileURLToPath(
    new URL("../../../apps/counter/src/main.ts", import.meta.url),
  );
  const core = fileURLToPath(
    new URL("../src/web/messaging.ts", import.meta.url),
  );
  const blob = "const url = URL.createObjectURL(blob);\nnew Worker(url);";
  expect(await shippedFiles(app, blob)).toContain(
    "__sveltenative/worker-runtime.js",
  );
  expect(
    await shippedFiles(app, 'const W = globalThis["Worker"];\nnew W(url);'),
  ).toContain("__sveltenative/worker-runtime.js");
  expect(await shippedFiles(app, "void Worker;")).toContain(
    "__sveltenative/worker-runtime.js",
  );
  expect(await shippedFiles(app, "export const ServiceWorkers = 1;")).toEqual([
    "__sveltenative/script-parser.js",
    "__sveltenative/script-parser.js.map",
    "__sveltenative/workers.json",
  ]);
  expect(await shippedFiles(core, blob)).not.toContain(
    "__sveltenative/worker-runtime.js",
  );
}, 60_000);

it("keeps class fields and private members native for Hermes V1", async () => {
  const code = await workerRuntime();
  expect(code).toMatch(/this\.#\w+/);
  expect(code).not.toContain("classPrivateFieldInitSpec");
}, 60_000);

it("lowers only the modules that hold async generators, which Hermes V1 lacks", async () => {
  const transform = Reflect.get(lowerAsyncGenerators(), "transform") as (
    code: string,
    id: string,
  ) => Promise<{ code: string } | null>;
  const lowered = await transform(
    "export class Feed { #items = [1]; async *[Symbol.asyncIterator]() { yield* this.#items; } }",
    "/feed.js",
  );
  expect(lowered?.code).not.toMatch(/async\s*\*/);
  expect(
    await transform(
      "export async function load() { for await (const x of []) return x; }",
      "/load.js",
    ),
  ).toBeNull();
});
