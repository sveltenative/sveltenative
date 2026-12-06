import type { IncomingMessage } from "node:http";
import type { SourceMapPayload } from "node:module";
import {
  eachMapping,
  originalPositionFor,
  TraceMap,
} from "@jridgewell/trace-mapping";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { Buffer } from "node:buffer";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { get } from "node:http";
import { SourceMap } from "node:module";
import { networkInterfaces, tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { compile, VERSION } from "svelte/compiler";
import { build, createServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Platform } from "@sveltenative/core/platform";
import { annotate } from "@sveltenative/core/locations";
import { networkHost } from "@sveltenative/core/native-environment";
import { fixSvelte } from "@sveltenative/core/svelte-fixes";
import { svelteNative } from "@sveltenative/core/vite";
import type { State } from "../src/tailwind/runtime.ts";
import type { Rgba } from "../src/tailwind/values.ts";
import { buildClassTable } from "../src/tailwind/build.ts";
import {
  arithmetic,
  classKey,
  resolveClasses,
} from "../src/tailwind/runtime.ts";
import { parseColor, toHex, Unsupported } from "../src/tailwind/values.ts";
import { tailwind } from "../src/tailwind/vite.ts";
import { removeTempRoots, svelteConfig, tempRoot } from "./temp-root.ts";

function native(
  attrs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(attrs ?? {}).filter(
      ([key]) =>
        key !== "boxstyle" && key !== "boxqueries" && key !== "$layout",
    ),
  );
}

const base: State = {
  dark: false,
  width: 800,
  height: 600,
  reduceMotion: false,
  rtl: false,
  disabled: false,
  platform: "unknown",
  idiom: "phone",
  increaseContrast: false,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  pixelRatio: 2,
  fontScale: 1,
  containers: {},
};

const fixtures = [
  "test/size",
  "test/mapped",
  "test/native.ts",
  "test/components",
];

afterEach(removeTempRoots);

const budget = { minified: 298_500, gzipped: 91_300 };

async function bundle(
  options: { mode?: string; entry?: string; platform?: Platform } = {},
): Promise<{ code: string; map: string; files: Array<string> }> {
  const mode = options.mode ?? "production";
  vi.stubEnv("NODE_ENV", mode);
  const entry = options.entry ?? "test/size/main.ts";
  const result = await build({
    root: path.isAbsolute(entry) ? path.dirname(entry) : tempRoot(...fixtures),
    configFile: false,
    logLevel: "silent",
    mode,
    plugins: [
      svelte({ configFile: svelteConfig }),
      svelteNative({
        entry,
        outFile: "size/app.js",
        platform: options.platform,
      }),
    ],
    build: { write: false },
    resolve: {
      alias: {
        "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
      },
    },
  });
  vi.unstubAllEnvs();
  const outputs = Array.isArray(result) ? result : [result];
  let code = "";
  let map = "";
  const files = new Array<string>();
  for (const output of outputs) {
    if (!("output" in output)) continue;
    for (const file of output.output) {
      files.push(file.fileName);
      if (file.type === "chunk") ({ code } = file);
      else if (file.fileName.endsWith(".map")) map = String(file.source);
    }
  }
  return { code, map, files };
}

async function request(
  url: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; tag: string; type: string; body: string }> {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { headers }, resolve).on("error", reject);
  });
  let body = "";
  for await (const chunk of response) body += String(chunk);
  return {
    status: response.statusCode ?? 0,
    tag: response.headers.etag ?? "",
    type: response.headers["content-type"] ?? "",
    body,
  };
}

async function served(
  url: string,
): Promise<Awaited<ReturnType<typeof request>>> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await request(url);
    if (response.status === 200) return response;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${url} never loaded.`);
}

describe("the Vite plugin", () => {
  it("keeps the renderer and the host polyfills within budget", async () => {
    const { code } = await bundle();
    const size = { minified: code.length, gzipped: gzipSync(code).length };
    expect(size.minified).toBeGreaterThan(budget.minified / 2);
    expect(size.minified).toBeLessThanOrEqual(budget.minified);
    expect(size.gzipped).toBeLessThanOrEqual(budget.gzipped);
  }, 60_000);

  it("minifies production builds and leaves out the development checks", async () => {
    const { code, files } = await bundle();
    expect(files.toSorted((a, b) => a.localeCompare(b))).toEqual([
      "app.js",
      "app.js.map",
    ]);
    expect(code.split("\n").length).toBeLessThan(50);
    expect(code).not.toContain("doesn't have an attribute");
    expect(code).not.toContain("handle from bind:this");
    expect(code).not.toContain("stepUp");
  }, 60_000);

  it("writes production source maps without the sources or a link to them", async () => {
    const production = await bundle();
    expect(production.code).not.toContain("sourceMappingURL");
    expect(JSON.parse(production.map)).toHaveProperty("mappings");
    expect(JSON.parse(production.map)).not.toHaveProperty("sourcesContent");
    const development = await bundle({ mode: "development" });
    expect(development.code).toContain("sourceMappingURL=app.js.map");
    expect(JSON.parse(development.map)).toHaveProperty("sourcesContent");
  }, 60_000);

  it("keeps development builds readable and checks names", async () => {
    const { code } = await bundle({ mode: "development" });
    expect(code.split("\n").length).toBeGreaterThan(1000);
    expect(code).toContain("doesn't have an attribute");
  }, 60_000);

  it("stamps elements in blocks and components, skips markup, and escapes the path", () => {
    const source =
      '<script lang="ts">\n  const shown: boolean = true;\n</script>\n\n{#if shown}\n  <div><p>Hi <b>there</b></p></div>\n{/if}\n<Card><div /></Card>\n';
    const stamped = annotate(source, "/app/src/{id}/A&B.svelte", "/app", {
      stamps: true,
    });
    const file = "src/&#123;id&#125;/A&#38;B.svelte";
    expect(stamped?.code).toBe(
      `<script lang="ts">\n  const shown: boolean = true;\n</script>\n\n{#if shown}\n  <div data-loc="${file}:6:3"><p>Hi <b>there</b></p></div>\n{/if}\n<Card><div data-loc="${file}:8:7" /></Card>\n`,
    );
    expect(() =>
      compile(stamped?.code ?? "", { filename: "A.svelte" }),
    ).not.toThrow();
    expect(
      annotate("<Card />", "/app/src/A.svelte", "/app", { stamps: true }),
    ).toBeNull();
    expect(
      annotate("<div", "/app/src/A.svelte", "/app", { stamps: true }),
    ).toBeNull();
  });

  it("declares the modifier attributes that an element sets from expressions", () => {
    const source =
      '<div spacing={4} opacity={faded ? 0.5 : undefined} padding="8" {background} label="a {b}" onclick={go}><p>Hi</p></div>';
    expect(
      annotate(source, "/app/src/A.svelte", "/app", { stamps: false })?.code,
    ).toBe(
      '<div data-declare="opacity background" spacing={4} opacity={faded ? 0.5 : undefined} padding="8" {background} label="a {b}" onclick={go}><p>Hi</p></div>',
    );
    expect(
      annotate("<div padding={8} />", "/app/src/A.svelte", "/app", {
        stamps: false,
      }),
    ).toBeNull();
    expect(
      annotate(
        "<div class=\"p-2 {on ? `bg-red` : ''}\" class:m-1={on} />",
        "/app/src/A.svelte",
        "/app",
        { stamps: false },
      )?.code,
    ).toBe(
      '<div data-declare-classes="p-2 bg-red m-1" class="p-2 {on ? `bg-red` : \'\'}" class:m-1={on} />',
    );
  });

  it("stamps each element with its source location in development builds only", async () => {
    const development = await bundle({ mode: "development" });
    expect(development.code).toContain("test/size/Hello.svelte:1:1");
    const production = await bundle();
    expect(production.code).not.toContain("data-loc");
  }, 60_000);

  it("replaces process.env.NODE_ENV, which JavaScriptCore doesn't define", async () => {
    const entry = path.join(tempRoot(), "main.ts");
    writeFileSync(entry, "export const mode = process.env.NODE_ENV;\n");
    const production = await bundle({ entry });
    expect(production.code).not.toContain("process.env");
    expect(production.code).toMatch(/["'`]production["'`]/);
    const development = await bundle({ entry, mode: "development" });
    expect(development.code).not.toContain("process.env");
    expect(development.code).toMatch(/["'`]development["'`]/);
  });

  it("injects the class table only into modules that import mountApp", async () => {
    const { transform } = tailwind({ css: "app.css" });
    if (typeof transform !== "function")
      throw new TypeError("Expected a transform hook");
    const inject = async (code: string): Promise<unknown> =>
      Reflect.apply(transform, {}, [code, "/app/src/main.ts"]);
    expect(
      await inject(
        'import { mountApp } from "@sveltenative/core";\nmountApp(App);\n',
      ),
    ).not.toBeNull();
    expect(
      await inject(
        "export function mountApp(root) {}\nthrow new Error(`Pass it to mountApp().`);\n",
      ),
    ).toBeNull();
  });

  it("installs the web APIs before any module of the app runs", async () => {
    const entry = path.join(tempRoot(), "main.ts");
    writeFileSync(
      entry,
      'import { SvelteURLSearchParams } from "svelte/reactivity";\nexport const Params = SvelteURLSearchParams;\n',
    );
    const { code } = await bundle({ entry, mode: "development" });
    const install = code.indexOf("installWebAPIs();");
    expect(install).toBeGreaterThan(-1);
    expect(install).toBeLessThan(code.indexOf("extends URLSearchParams"));
  });

  it("resolves a .svelte import to the file named for the platform when there is one", async () => {
    const folder = tempRoot();
    const entry = path.join(folder, "main.ts");
    const files: Record<string, string> = {
      "main.ts":
        'import Greeting from "./Greeting.svelte";\nimport Footer from "./Footer.svelte";\nexport { Greeting, Footer };\n',
      "Greeting.svelte": "<p>Shared greeting</p>\n",
      "Greeting.ios.svelte": "<p>ios greeting</p>\n",
      "Greeting.android.svelte": "<p>android greeting</p>\n",
      "Greeting.web.svelte": "<p>web greeting</p>\n",
      "Footer.svelte": "<p>Shared footer</p>\n",
      "Footer.ios.svelte": "<ios:tip><p>ios footer</p></ios:tip>\n",
    };
    for (const [name, content] of Object.entries(files))
      writeFileSync(path.join(folder, name), content);
    const platforms = ["ios", "android", "web"] as const;
    for (const platform of platforms) {
      const { code } = await bundle({ entry, platform });
      expect(code).toContain(`${platform} greeting`);
      for (const other of platforms) {
        if (other !== platform) expect(code).not.toContain(`${other} greeting`);
      }
      expect(code).not.toContain("Shared greeting");
      expect(code).toContain(
        platform === "ios" ? "ios footer" : "Shared footer",
      );
    }
  }, 60_000);

  it("bundles the linear keyed each fix into Svelte's each block", async () => {
    const { code } = await bundle({
      mode: "development",
      entry: "test/native.ts",
    });
    expect(code).toContain("new Map()).set(current, stashed.length)");
    expect(code).not.toContain("new Set()).add(current)");
  }, 60_000);

  it("returns the patched each block without a source map", () => {
    const file = path.resolve(
      "node_modules/svelte/src/internal/client/dom/blocks/each.js",
    );
    const fixed = fixSvelte(readFileSync(file, "utf8"), file);
    expect(fixed?.map).toBeNull();
    expect(fixed?.code).toContain("new Map()).set(current, stashed.length)");
  });

  it("patches each Svelte file it fixes in the installed Svelte", () => {
    for (const file of [
      "client/dom/elements/events.js",
      "client/dom/blocks/snippet.js",
      "client/dev/validation.js",
      "flags/custom-renderer.js",
    ]) {
      const id = path.resolve(`node_modules/svelte/src/internal/${file}`);
      const fixed = fixSvelte(readFileSync(id, "utf8"), id);
      expect(fixed?.code, file).not.toBe(readFileSync(id, "utf8"));
      expect(fixSvelte(fixed?.code ?? "", id), file).toBeNull();
    }
  });

  it("leaves other files and an each block that Svelte already fixed alone", () => {
    const each = "/node_modules/svelte/src/internal/client/dom/blocks/each.js";
    expect(
      fixSvelte("(seen ??= new Set()).add(current);", "/src/each.js"),
    ).toBeNull();
    expect(
      fixSvelte("(seen ??= new Map()).set(current, stashed.length);", each),
    ).toBeNull();
  });

  it("stops the build when Svelte's each block no longer matches the fix", () => {
    const each = "/node_modules/svelte/src/internal/client/dom/blocks/each.js";
    const message = `svelteNative(): Svelte Native patches Svelte's keyed each block so that reversing a long list doesn't slow down, but Svelte ${VERSION} changed that code and the patch no longer applies. Install a Svelte version that this version of Svelte Native supports, or update sveltenative.`;
    expect(() => fixSvelte("export {};", each)).toThrow(message);
    expect(() => fixSvelte("(seen ??= new Set()).add(current);", each)).toThrow(
      message,
    );
  });

  it("explains a missing entry and an outFile that isn't JavaScript", async () => {
    await expect(bundle({ entry: "test/size/missing.ts" })).rejects.toThrow(
      "svelteNative(): there's no entry file at test/size/missing.ts.",
    );
    expect(() => svelteNative({ outFile: "ios/MyApp/Resources" })).toThrow(
      'svelteNative(): outFile must be the path of a .js file, such as "ios/MyApp/Resources/app.js", not "ios/MyApp/Resources".',
    );
  }, 60_000);

  it("builds in watch mode and serves the bundle when hot replacement is off", async () => {
    const outDir = tempRoot();
    const server = await createServer({
      root: tempRoot(...fixtures),
      configFile: false,
      logLevel: "silent",
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({
          entry: "test/size/main.ts",
          outFile: `${outDir}/app.js`,
        }),
      ],
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
      server: { port: 0, hmr: false },
    });
    await server.listen();
    try {
      const address = server.httpServer?.address();
      const port = typeof address === "object" ? address?.port : null;
      const base = `http://localhost:${port}`;
      const bundle = await served(`${base}/app.js`);
      expect(bundle.type).toBe("text/javascript");
      expect(bundle.body).toContain("doesn't have an attribute");
      const unchanged = await request(`${base}/app.js`, {
        "if-none-match": bundle.tag,
      });
      expect(unchanged.status).toBe(304);
      const map = await served(`${base}/app.js.map`);
      expect(map.type).toBe("application/json");
      expect(JSON.parse(map.body)).toHaveProperty("mappings");
      const source = await request(`${base}/test/size/main.ts`);
      expect(source.status).toBe(200);
      expect(source.tag).toMatch(/^W\//);
      expect(source.body).toContain("mountApp");
      const versioned = await request(`${base}/app.js?v=1`);
      expect(versioned.tag).toBe(bundle.tag);
    } finally {
      await server.close();
    }
  }, 60_000);

  it("hands the watcher only the paths outside the project, each once", async () => {
    const root = realpathSync(
      mkdtempSync(path.join(tmpdir(), "sveltenative-watch-")),
    );
    const outside = realpathSync(
      mkdtempSync(path.join(tmpdir(), "sveltenative-swift-")),
    );
    mkdirSync(path.join(root, "src", "routes"), { recursive: true });
    writeFileSync(path.join(root, "src", "app.css"), "");
    writeFileSync(path.join(root, "src", "main.ts"), "");
    writeFileSync(
      path.join(root, "src", "routes", "+page.svelte"),
      '<p class="p-2">Home</p>\n',
    );
    const added = new Array<string>();
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [
        {
          name: "record-watched-paths",
          configureServer({ watcher }) {
            const add = watcher.add.bind(watcher);
            watcher.add = (paths) => {
              added.push(...[paths].flat());
              return add(paths);
            };
          },
        },
        tailwind({ css: "src/app.css" }),
        svelteNative({
          entry: "src/main.ts",
          outFile: "out/app.js",
          swift: outside,
        }),
      ],
      server: { port: 0, hmr: false, ws: false },
    });
    try {
      const { pluginContainer } = server.environments.client;
      await pluginContainer.load("\0virtual:sveltenative/tailwind");
      await pluginContainer.load("\0virtual:sveltenative/tailwind");
      server.watcher.add(root);
      server.watcher.add([root, path.join(root, "src")]);
      expect(added).toEqual([outside, path.join(root, "src")]);
    } finally {
      await server.close();
    }
  }, 60_000);

  it("syncs route types when the project path goes through a symlink", async () => {
    const root = realpathSync(
      mkdtempSync(path.join(tmpdir(), "sveltenative-link-")),
    );
    const folder = `${root}-link`;
    symlinkSync(root, folder);
    mkdirSync(path.join(root, "src", "routes"), { recursive: true });
    writeFileSync(path.join(root, "src", "main.ts"), "");
    writeFileSync(
      path.join(root, "src", "routes", "+page.svelte"),
      "<p>Home</p>\n",
    );
    await build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({
          entry: path.join(folder, "src", "main.ts"),
          outFile: "out/app.js",
        }),
      ],
      build: { write: false },
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
    });
    expect(
      existsSync(path.join(root, ".sveltenative/types/src/routes.d.ts")),
    ).toBe(true);
  }, 60_000);
});

async function loadTable(isStrict: boolean): Promise<unknown> {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), "sveltenative-strict-")),
  );
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src", "app.css"), "");
  writeFileSync(
    path.join(root, "src", "Page.svelte"),
    '<p class="p-2 bg-[nope]">Home</p>\n',
  );
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [tailwind({ css: "src/app.css", strict: isStrict })],
    server: { port: 0, hmr: false, ws: false },
  });
  try {
    return await server.environments.client.pluginContainer.load(
      "\0virtual:sveltenative/tailwind",
    );
  } finally {
    await server.close();
  }
}

describe("tailwind lowering in a build", () => {
  it("lowers stacks that a scoped rule or a fixed style string lays out, after the preprocess and before the style compile", async () => {
    const root = tempRoot();
    mkdirSync(path.join(root, "src"));
    const files: Record<string, string> = {
      "app.css": '@import "tailwindcss";\n',
      "main.ts":
        'import { mountApp } from "@sveltenative/core";\nimport App from "./App.svelte";\nmountApp(App);\n',
      "App.svelte":
        '<div class="stack"><p>a</p></div>\n<div style="display: flex; flex-direction: column; gap: 4px; padding: 8px"><p>b</p></div>\n<style>\n  .stack { display: flex; flex-direction: column; gap: 8px; padding: 16px; }\n</style>\n',
    };
    for (const [name, text] of Object.entries(files))
      writeFileSync(path.join(root, "src", name), text);
    vi.stubEnv("NODE_ENV", "development");
    const result = await build({
      root,
      configFile: false,
      logLevel: "silent",
      mode: "development",
      plugins: [
        svelte({ configFile: svelteConfig }),
        tailwind({ css: "src/app.css" }),
        svelteNative({ entry: "src/main.ts", outFile: "out/app.js" }),
      ],
      build: { write: false },
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
    });
    vi.unstubAllEnvs();
    const outputs = Array.isArray(result) ? result : [result];
    const code = outputs
      .flatMap((output) => ("output" in output ? output.output : []))
      .map((file) => (file.type === "chunk" ? file.code : ""))
      .join("\n");
    expect(code).toMatch(
      /"sn:column",\s*\{\s*loweredfrom: "div",\s*alignment: "leading",\s*boxitems: "stretch",\s*"data-loc": "src\/App\.svelte:1:1",\s*class: "stack svelte-\w+"/,
    );
    expect(code).toMatch(
      /"sn:column",\s*\{\s*loweredfrom: "div",\s*alignment: "leading",\s*boxitems: "stretch",\s*"data-loc": "src\/App\.svelte:2:1",\s*style: "padding: 8px"/,
    );
    expect(code).toMatch(/set_attribute\(sn_column, "spacing", 8\)/);
    expect(code).toMatch(
      /set_attribute\(sibling\(sn_column, 2\), "spacing", 4\)/,
    );
    const registered = code.slice(
      code.lastIndexOf("registerStyles("),
      code.lastIndexOf("registerInlineStyles("),
    );
    expect(registered).toContain('"stack": [{');
    expect(registered).toContain('"padding-top"');
    expect(registered).not.toContain("display");
    expect(registered).not.toContain("row-gap");
    expect(code).toMatch(/registerInlineStyles\(\{\s*"padding: 8px": \[/);
  }, 60_000);
});

describe("tailwind strict mode", () => {
  it("fails to load the class table with every unsupported class named", async () => {
    await expect(loadTable(true)).rejects.toThrow(
      /"p-2" in src\/Page\.svelte[\s\S]*"bg-\[nope\]" in src\/Page\.svelte/,
    );
    await expect(loadTable(false)).resolves.toBeDefined();
  }, 60_000);
});

async function serveOn(outDir: string, host: string, isHot = false) {
  const server = await createServer({
    root: tempRoot(...fixtures),
    configFile: false,
    logLevel: "silent",
    plugins: [
      svelte({ configFile: svelteConfig }),
      svelteNative({ entry: "test/size/main.ts", outFile: `${outDir}/app.js` }),
    ],
    resolve: {
      alias: {
        "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
      },
    },
    server: { host, port: 0, hmr: isHot },
  });
  await server.listen();
  return server;
}

describe("the dev server listing", () => {
  it("writes the network address beside the bundle, and removes it when the server closes", async () => {
    const lan = Object.values(networkInterfaces())
      .flat()
      .find((address) => address?.family === "IPv4" && !address.internal);
    const outDir = tempRoot();
    const listing = path.join(outDir, "dev-server.json");
    writeFileSync(listing, '{"url":"http://10.0.0.9:5173/app.js"}\n');
    const local = await serveOn(outDir, "127.0.0.1");
    expect(existsSync(listing)).toBe(false);
    await local.close();
    const server = await serveOn(outDir, "0.0.0.0");
    try {
      if (lan == null) {
        expect(existsSync(listing)).toBe(false);
        return;
      }
      const address = server.httpServer?.address();
      const port = typeof address === "object" ? address?.port : null;
      const { url } = JSON.parse(readFileSync(listing, "utf8")) as {
        url: string;
      };
      expect(url).toMatch(
        new RegExp(
          String.raw`^http://\d+\.\d+\.\d+\.\d+:${String(port)}/app\.js$`,
        ),
      );
      const bundle = await served(url);
      expect(bundle.type).toBe("text/javascript");
    } finally {
      await server.close();
    }
    expect(existsSync(listing)).toBe(false);
  }, 60_000);
});

describe("the source map", () => {
  it("maps errors thrown in route files back to their own lines", async () => {
    const { code, map } = await bundle({ entry: "test/mapped/main.ts" });
    const lookup = new SourceMap(JSON.parse(map) as SourceMapPayload);
    const origin = (text: string): { file: string; line: number } => {
      const offset = code.indexOf(text) - 1;
      expect(offset).toBeGreaterThan(0);
      const before = code.slice(0, offset).split("\n");
      const entry = lookup.findEntry(
        before.length - 1,
        before.at(-1)?.length ?? 0,
      );
      return "originalSource" in entry
        ? { file: entry.originalSource, line: entry.originalLine + 1 }
        : { file: "", line: 0 };
    };
    const load = origin("Route load failed on purpose");
    expect(load.file).toMatch(/test\/mapped\/routes\/broken\/\+page\.ts$/);
    expect(load.line).toBe(2);
    const handler = origin("Page handler failed on purpose");
    expect(handler.file).toMatch(/test\/mapped\/routes\/\+page\.svelte$/);
    expect(handler.line).toBe(3);
  }, 60_000);
});

describe("a production build", () => {
  it("removes a dev server listing beside the bundle, and the dev server's own build keeps it", async () => {
    const outDir = tempRoot();
    const listing = path.join(outDir, "dev-server.json");
    writeFileSync(listing, '{"url":"http://10.0.0.9:5173/app.js"}\n');
    await build({
      root: tempRoot(...fixtures),
      configFile: false,
      logLevel: "silent",
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({
          entry: "test/size/main.ts",
          outFile: `${outDir}/app.js`,
        }),
      ],
      build: { write: false },
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
    });
    expect(existsSync(listing)).toBe(false);
    const server = await serveOn(outDir, "0.0.0.0", true);
    try {
      const stub = path.join(outDir, "app.js");
      const contents = (): string =>
        existsSync(stub) ? readFileSync(stub, "utf8") : "";
      const deadline = Date.now() + 30_000;
      while (!contents().includes("startRunner") && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      expect(contents()).toContain("startRunner");
      expect(existsSync(listing)).toBe(
        networkHost(server.config.server.host) != null,
      );
    } finally {
      await server.close();
    }
  }, 60_000);

  it("compiles to Hermes bytecode with a source map into the bundle", async () => {
    const outDir = tempRoot();
    await build({
      root: tempRoot(...fixtures),
      configFile: false,
      logLevel: "silent",
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({
          entry: "test/size/main.ts",
          outFile: `${outDir}/app.js`,
          hermes: true,
        }),
      ],
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
    });
    const bytecode = readFileSync(path.join(outDir, "app.hbc"));
    expect(bytecode.subarray(0, 8).toString("hex")).toBe("c61fbc03c103191f");
    const map = JSON.parse(
      readFileSync(path.join(outDir, "app.hbc.map"), "utf8"),
    ) as { sources: Array<string>; mappings: string };
    expect(map.sources).toEqual([path.join(outDir, "app.js")]);
    expect(map.mappings).not.toBe("");
    const source = readFileSync(path.join(outDir, "app.js"), "utf8");
    expect(source).toContain('"toSorted"');
    const { code } = await bundle();
    expect(code).not.toContain('"toSorted"');
  }, 60_000);
});

const hermesMagic = "c61fbc03c103191f";

async function hermesBuild(
  root: string,
  { entry = "test/size/main.ts", mode = "production" } = {},
): Promise<string> {
  const outDir = tempRoot();
  vi.stubEnv("NODE_ENV", mode);
  try {
    await build({
      root,
      configFile: false,
      logLevel: "silent",
      mode,
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({ entry, outFile: `${outDir}/app.js`, hermes: true }),
      ],
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
    });
  } finally {
    vi.unstubAllEnvs();
  }
  return outDir;
}

function appRoot(files: Record<string, string>): string {
  const root = tempRoot();
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  return root;
}

describe("builds for Hermes", () => {
  it("compiles development builds to bytecode and maps an address back to the component", async () => {
    const outDir = await hermesBuild(tempRoot(...fixtures), {
      mode: "development",
    });
    const bytecode = readFileSync(path.join(outDir, "app.hbc"));
    expect(bytecode.subarray(0, 8).toString("hex")).toBe(hermesMagic);
    expect(
      readdirSync(outDir)
        .filter((name) => name.startsWith("app."))
        .toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(["app.hbc", "app.hbc.map", "app.js", "app.js.map"]);
    const addresses = new TraceMap(
      readFileSync(path.join(outDir, "app.hbc.map"), "utf8"),
    );
    const bundleMap = new TraceMap(
      readFileSync(path.join(outDir, "app.js.map"), "utf8"),
    );
    const sources = new Set<string>();
    eachMapping(addresses, (mapping) => {
      if (mapping.originalLine == null) return;
      const original = originalPositionFor(bundleMap, {
        line: mapping.originalLine,
        column: mapping.originalColumn,
      });
      if (original.source != null) sources.add(path.basename(original.source));
    });
    expect(sources).toContain("Hello.svelte");
  }, 60_000);

  it("bundles async generators in an app that doesn't install the oxc runtime", async () => {
    const root = appRoot({
      "src/main.ts": `async function* lines(chunks: Array<string>) {
  for await (const chunk of chunks) yield chunk.trim();
}
export async function collect(): Promise<Array<string>> {
  const seen: Array<string> = [];
  for await (const line of lines([" a ", " b "])) seen.push(line);
  return seen;
}
Object.assign(globalThis, { collect });
`,
    });
    expect(existsSync(path.join(root, "node_modules", "@oxc-project"))).toBe(
      false,
    );
    const outDir = await hermesBuild(root, { entry: "src/main.ts" });
    const code = readFileSync(path.join(outDir, "app.js"), "utf8");
    expect(code).not.toMatch(/async\s*function\s*\*|for\s+await/);
    expect(
      readFileSync(path.join(outDir, "app.hbc")).subarray(0, 8).toString("hex"),
    ).toBe(hermesMagic);
  }, 60_000);

  it("flags each use of the RegExp v flag with the line it's on", async () => {
    const root = appRoot({
      "src/main.ts": `import { mountApp } from "@sveltenative/core";
import App from "./App.svelte";

mountApp(App);
`,
      "src/App.svelte": [
        '<script lang="ts">',
        "  const letters = /[[a-z]--[aeiou]]/v;",
        '  const marks = new RegExp("[[a-z]&&[c]]", "gv");',
        "</script>",
        "",
        '<p>{letters.test("b")} {marks.flags}</p>',
        "",
      ].join("\n"),
    });
    const failure = hermesBuild(root, { entry: "src/main.ts" });
    await expect(failure).rejects.toThrow(
      "Hermes doesn't support the RegExp v flag",
    );
    await expect(failure).rejects.toThrow(
      `${path.join(root, "src", "App.svelte")}:2:19`,
    );
    await expect(failure).rejects.toThrow(
      `${path.join(root, "src", "App.svelte")}:3:17`,
    );
  }, 60_000);

  it("serves the bytecode and its source map from the dev server", async () => {
    const outDir = tempRoot();
    const server = await createServer({
      root: tempRoot(...fixtures),
      configFile: false,
      logLevel: "silent",
      plugins: [
        svelte({ configFile: svelteConfig }),
        svelteNative({
          entry: "test/size/main.ts",
          outFile: `${outDir}/app.js`,
          hermes: true,
        }),
      ],
      resolve: {
        alias: {
          "@sveltenative/core": path.resolve(import.meta.dirname, "../src"),
        },
      },
      server: { port: 0, hmr: false },
    });
    await server.listen();
    try {
      const address = server.httpServer?.address();
      const port = typeof address === "object" ? address?.port : null;
      const base = `http://localhost:${port}`;
      const bytecode = await served(`${base}/app.hbc`);
      expect(bytecode.type).toBe("application/octet-stream");
      const response = await fetch(`${base}/app.hbc`);
      expect(
        Buffer.from(await response.arrayBuffer())
          .subarray(0, 8)
          .toString("hex"),
      ).toBe(hermesMagic);
      const unchanged = await request(`${base}/app.hbc`, {
        "if-none-match": bytecode.tag,
      });
      expect(unchanged.status).toBe(304);
      const map = await served(`${base}/app.hbc.map`);
      expect(map.type).toBe("application/json");
      expect(JSON.parse(map.body)).toHaveProperty("mappings");
    } finally {
      await server.close();
    }
  }, 60_000);
});

describe("tailwind class table", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-tailwind-"));
  writeFileSync(
    path.join(dir, "app.css"),
    '@import "tailwindcss";\n@custom-variant dark (&:where(.dark, .dark *));\n',
  );
  writeFileSync(
    path.join(dir, "App.svelte"),
    '<sn:column class="p-4 bg-white dark:bg-black md:p-2 transition-opacity grid-cols-2"></sn:column>\n',
  );

  it("maps utilities to attributes, conditions, and breakpoints", async () => {
    const { table, warnings, files } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    expect(table.tokens["p-4"]?.[0]?.attrs).toMatchObject({
      padding: { top: 16, leading: 16, bottom: 16, trailing: 16 },
    });
    expect(table.tokens["bg-white"]?.[0]?.attrs).toEqual({
      background: "#ffffff",
    });
    expect(table.tokens["dark:bg-black"]?.[0]).toMatchObject({
      when: ["dark"],
    });
    expect(table.tokens["md:p-2"]?.[0]).toMatchObject({ when: [">=768"] });
    expect(table.breakpoints).toContain(768);
    expect(files).toContain(dir);
    expect(warnings).toEqual([]);
  }, 60_000);
});

describe("tailwind class scanning", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-scan-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "Scan.svelte"),
    [
      '<script lang="ts">',
      '  import { cn } from "./cn.ts";',
      '  let { checked = false, color = "red", wide = false } = $props();',
      '  const extra = cn("p-2", wide && "m-1");',
      "</script>",
      "<p class=\"text-emerald-500 {checked ? 'font-bold' : ''}\">Don't</p>",
      "<p class=\"{color === 'red' ? 'text-orange-500' : 'text-teal-500'}\">It's</p>",
      '<p class:underline={checked} labelclass="italic">Plain</p>',
      '<sn:column class="p-4 bg-white"></sn:column>',
      "<sn:column class={extra}></sn:column>",
      '<sn:column class={{ "gap-3": wide, truncate: checked }}></sn:column>',
      "",
    ].join("\n"),
  );

  it("reads class names from mixed attributes, expressions, directives, and helper calls", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    for (const token of [
      "text-emerald-500",
      "font-bold",
      "text-orange-500",
      "text-teal-500",
      "underline",
      "italic",
      "p-2",
      "m-1",
      "p-4",
      "bg-white",
      "gap-3",
      "truncate",
    ])
      expect(table.tokens[token], token).toBeDefined();
    expect(table.statics[classKey("sn:column", "p-4 bg-white")]).toBeDefined();
    expect(warnings).toEqual([]);
  }, 60_000);
});

describe("tailwind class scanning in scripts", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-script-scan-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "variants.ts"),
    [
      'import { cn } from "./cn.ts";',
      "export const button = (variant: string, size: string) =>",
      "  cn(",
      '    "px-4",',
      '    variant === "x" && "bg-red-500",',
      '    size === "lg" ? "text-lg" : "text-sm",',
      '    { "font-bold": variant !== "plain" },',
      '    "bg-blu-500",',
      "  );",
      "",
    ].join("\n"),
  );

  it("warns only about class names in helper calls", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    for (const token of [
      "px-4",
      "bg-red-500",
      "text-lg",
      "text-sm",
      "font-bold",
    ])
      expect(table.tokens[token], token).toBeDefined();
    expect(warnings).toEqual([
      `"bg-blu-500" in ${path.relative(process.cwd(), path.join(dir, "variants.ts"))} isn't a Tailwind utility.`,
    ]);
  }, 60_000);
});

describe("tailwind text and sizing utilities", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-utilities-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "Text.svelte"),
    '<p class="text-4xl text-xs tracking-tight leading-tight p-[1em]">x</p>\n<p class="aspect-video line-clamp-2 line-clamp-none tabular-nums font-[450] font-[350] font-[600] w-[calc(100%-2rem)]">x</p>\n',
  );
  const bad = mkdtempSync(path.join(tmpdir(), "sveltenative-bad-size-"));
  writeFileSync(path.join(bad, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(bad, "Bad.svelte"),
    '<p class="text-[length:var(--missing)] p-4">x</p>\n',
  );

  it("maps aspect ratios, line clamps, numerals, and rounded weights", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const attrs = (token: string): Array<unknown> =>
      (table.tokens[token] ?? []).map((rule) => native(rule.attrs));
    expect(attrs("aspect-video")).toContainEqual({ aspectratio: 16 / 9 });
    expect(attrs("line-clamp-2")).toContainEqual({ lines: 2 });
    expect(attrs("line-clamp-none")).toContainEqual({ lines: null });
    expect(attrs("tabular-nums")).toContainEqual({ monospaceddigit: true });
    expect(attrs("font-[450]")).toContainEqual({ weight: "medium" });
    expect(attrs("font-[350]")).toContainEqual({ weight: "light" });
    expect(attrs("font-[600]")).toContainEqual({ weight: "semibold" });
    expect(warnings.map((warning) => warning.replace(/ in \S+/, ""))).toEqual([
      'Tailwind class "font-[450]" isn\'t supported by Svelte Native: font-weight: 450 uses the 500 weight, as a browser would.',
      'Tailwind class "font-[350]" isn\'t supported by Svelte Native: font-weight: 350 uses the 300 weight, as a browser would.',
      "Tailwind class \"w-[calc(100%-2rem)]\" isn't supported by Svelte Native: a length can't combine % with px.",
    ]);
  }, 60_000);

  it("resolves em against the element's own text size", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const resolve = (classes: string) =>
      resolveClasses(table, "p", classes, base).attrs;
    expect(resolve("text-4xl tracking-tight")).toMatchObject({
      size: 36,
      tracking: -0.9,
    });
    expect(resolve("tracking-tight")).toMatchObject({ tracking: -0.4 });
    expect(resolve("text-xs leading-tight")).toMatchObject({ linebox: 15 });
    expect(resolve("text-4xl leading-tight")).toMatchObject({ linebox: 45 });
    expect(resolve("text-xs p-[1em]")).toMatchObject({
      padding: { top: 12, leading: 12, bottom: 12, trailing: 12 },
    });
    expect(resolve("text-4xl p-[1em]")).toMatchObject({
      padding: { top: 36, leading: 36, bottom: 36, trailing: 36 },
    });
  }, 60_000);

  it("builds the rest of the table when one font size can't resolve", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(bad, "app.css"),
      sources: [bad],
      fonts: {},
    });
    expect(table.tokens["p-4"]).toBeDefined();
    expect(warnings).toEqual([
      expect.stringContaining('"text-[length:var(--missing)]"'),
    ]);
  }, 60_000);
});

describe("tailwind negated state variants", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-negated-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "Negated.svelte"),
    '<button class="not-disabled:p-1 enabled:p-2 not-hover:p-3 not-active:p-4 supports-grid:m-1 not-supports-grid:m-2 2xl:m-3 group-hover/item:m-4">x</button>\n',
  );

  it("applies enabled states and drops the negated hover and press states", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    expect(table.tokens["not-disabled:p-1"]?.[0]?.when).toEqual(["enabled"]);
    expect(table.tokens["enabled:p-2"]?.[0]?.when).toEqual(["enabled"]);
    expect(table.tokens["supports-grid:m-1"]?.[0]?.when).toBeUndefined();
    expect(table.tokens["not-supports-grid:m-2"]?.[0]?.when).toEqual(["web"]);
    expect(table.tokens["2xl:m-3"]?.[0]?.when).toEqual([">=1536"]);
    expect(native(table.tokens["group-hover/item:m-4"]?.[0]?.attrs)).toEqual({
      hovered: {
        margin: { top: 16, leading: 16, bottom: 16, trailing: 16 },
        $layout: {
          "margin-top": [25, 1, 16],
          "margin-end": [28, 1, 16],
          "margin-bottom": [27, 1, 16],
          "margin-start": [26, 1, 16],
        },
      },
    });
    expect(table.tokens["not-hover:p-3"]).toBeUndefined();
    expect(table.tokens["not-active:p-4"]).toBeUndefined();
    expect([
      ...new Set(warnings.map((warning) => /"([^"]+)"/.exec(warning)?.[1])),
    ]).toEqual(["not-hover:p-3", "not-active:p-4"]);
    const enabled = { ...base, disabled: false };
    const disabled = { ...base, disabled: true };
    expect(
      native(
        resolveClasses(table, "button", "not-disabled:p-1", enabled).attrs,
      ),
    ).toEqual({ padding: { top: 4, leading: 4, bottom: 4, trailing: 4 } });
    expect(
      resolveClasses(table, "button", "not-disabled:p-1", disabled).attrs,
    ).toEqual({});
  }, 60_000);
});

describe("tailwind class order", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-order-"));
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  writeFileSync(
    path.join(dir, "Order.svelte"),
    '<sn:column class="p-2 p-4 px-1 mt-2 m-4">x</sn:column>\n',
  );

  it("resolves conflicts by the stylesheet, not by the order in the class string", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const resolve = (classes: string) =>
      resolveClasses(table, "sn:column", classes, base).attrs;
    for (const [first, second] of [
      ["p-2", "p-4"],
      ["px-1", "p-4"],
      ["mt-2", "m-4"],
    ] as const)
      expect(resolve(`${first} ${second}`)).toEqual(
        resolve(`${second} ${first}`),
      );
    expect(resolve("p-4 p-2").padding).toEqual({
      top: 16,
      leading: 16,
      bottom: 16,
      trailing: 16,
    });
    expect(resolve("p-4 px-1").padding).toEqual({
      top: 16,
      leading: 4,
      bottom: 16,
      trailing: 4,
    });
  }, 60_000);
});

describe("tailwind dark theme variables", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-dark-vars-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@custom-variant dark (&:is(.dark *));
@theme inline {
  --color-primary: var(--primary);
  --color-card: var(--card);
}
:root {
  --primary: #111111;
  --card: #ffffff;
}
.dark {
  --primary: #eeeeee;
}
@media (prefers-color-scheme: dark) {
  :root {
    --card: #222222;
  }
}
`,
  );
  writeFileSync(
    path.join(dir, "Theme.svelte"),
    '<sn:column class="bg-primary text-card dark:text-primary p-4"></sn:column>\n',
  );

  it("switches theme variables that a dark selector or media query overrides", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const resolve = (classes: string, isDark: boolean) =>
      resolveClasses(table, "sn:column", classes, { ...base, dark: isDark })
        .attrs;
    expect(resolve("bg-primary", false)).toEqual({ background: "#111111" });
    expect(resolve("bg-primary", true)).toEqual({ background: "#eeeeee" });
    expect(resolve("text-card", false)).toEqual({ color: "#ffffff" });
    expect(resolve("text-card", true)).toEqual({ color: "#222222" });
    expect(resolve("dark:text-primary", true)).toEqual({ color: "#eeeeee" });
    expect(table.tokens["p-4"]).toHaveLength(1);
  }, 60_000);
});

describe("tailwind selector variants", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-selectors-"));
  const unsupported = [
    "peer-checked:bg-red-500",
    "aria-checked:p-1",
    "data-[state=open]:p-2",
    "first:p-3",
    "odd:p-4",
    "even:p-5",
    "open:p-6",
    "invalid:p-7",
    "required:p-8",
    "placeholder:p-9",
    "not-last:p-10",
    "has-[>svg]:px-3",
    "[&_svg]:pointer-events-none",
    "[&_svg:not([class*='size-'])]:size-4",
    "*:data-[slot=icon]:p-11",
    "*:p-12",
  ];
  const supported = [
    "hover:p-1",
    "active:p-2",
    "disabled:p-3",
    "dark:p-4",
    "rtl:p-5",
    "group-hover:p-6",
    "space-x-2",
  ];
  const button =
    "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 has-[>svg]:px-3 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4";
  writeFileSync(
    path.join(dir, "app.css"),
    '@import "tailwindcss";\n@custom-variant dark (&:where(.dark, .dark *));\n',
  );
  writeFileSync(
    path.join(dir, "Selectors.svelte"),
    `<sn:column class="${[...unsupported, ...supported].join(" ")}"></sn:column>\n`,
  );
  writeFileSync(
    path.join(dir, "Button.svelte"),
    `<button class="${button}"></button>\n`,
  );
  const shadcn = mkdtempSync(path.join(tmpdir(), "sveltenative-shadcn-"));
  writeFileSync(
    path.join(shadcn, "app.css"),
    '@import "tailwindcss";\n@custom-variant dark (&:is(.dark *));\n',
  );
  writeFileSync(
    path.join(shadcn, "Dark.svelte"),
    '<sn:column class="dark:p-4 dark:hover:p-2"></sn:column>\n',
  );

  it("reads a dark variant written as :is(.dark *)", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(shadcn, "app.css"),
      sources: [shadcn],
      fonts: {},
    });
    expect(warnings).toEqual([]);
    expect(table.tokens["dark:p-4"]?.[0]?.when).toEqual(["dark"]);
    expect(table.tokens["dark:hover:p-2"]?.[0]?.when).toEqual(["dark"]);
  }, 60_000);

  it("drops selectors that style other elements or states SwiftUI lacks, with one warning each", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    for (const token of unsupported) {
      expect(
        resolveClasses(table, "sn:column", token, base).attrs,
        token,
      ).toEqual({});
      expect(
        warnings.filter(
          (warning) =>
            warning.includes(`"${token}"`) &&
            warning.includes("Selectors.svelte"),
        ),
        token,
      ).toHaveLength(1);
    }
    for (const token of supported) {
      expect(
        warnings.some((warning) => warning.includes(`"${token}"`)),
        token,
      ).toBe(false);
    }
    expect(table.tokens["hover:p-1"]?.[0]?.attrs).toHaveProperty("hovered");
    expect(table.tokens["group-hover:p-6"]?.[0]?.attrs).toHaveProperty(
      "hovered",
    );
    expect(table.tokens["dark:p-4"]?.[0]?.when).toEqual(["dark"]);
    expect(table.tokens["rtl:p-5"]?.[0]?.when).toEqual(["rtl"]);
    expect(table.tokens["disabled:p-3"]?.[0]?.when).toEqual(["disabled"]);
    const attrs = resolveClasses(table, "button", button, base).attrs;
    expect(attrs).not.toHaveProperty("hittestable");
    expect(attrs).not.toHaveProperty("width");
    expect(attrs).not.toHaveProperty("height");
    expect(attrs).toMatchObject({ padding: { leading: 16, trailing: 16 } });
  }, 60_000);
});

describe("press and hover utilities from an app's own CSS", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-press-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@import "${path.resolve("src/tailwind/theme.css")}";
@custom-variant hover (&:not(:where(html[data-pointer="coarse"] *)):hover);
@theme {
  --brightness-hover: 1.125;
  --brightness-active: 0.875;
  --shadow-xs: rgba(50, 50, 93, 0.25) 0px 2px 5px -1px, rgba(0, 0, 0, 0.3) 0px 1px 3px -1px;
  --shadow-lg: rgba(0, 0, 0, 0.1) 0px 2px 3px, rgba(0, 0, 0, 0.1) 0px 4px 6px;
  --shadow-inset-sm: rgba(0, 0, 0, 0.07) 0px 1px 2px inset, rgba(0, 0, 0, 0.07) 0px 2px 4px inset;
}
@utility transition-hover {
  transition-property: scale, box-shadow, filter;
  transition-timing-function: ease-in-out;
  transition-duration: 0.2s;
}
@utility hover-xs {
  @apply transition-hover hover:scale-103 hover:shadow-lg hover:brightness-(--brightness-hover);
}
@utility active-md {
  @apply active:shadow-inset-sm active:brightness-active active:scale-99;
}
`,
  );
  writeFileSync(
    path.join(dir, "Press.svelte"),
    '<button class="shadow-xs hover-xs active-md"><p>Save</p></button>\n<button class="ring-2 hover:ring-4 active:bg-linear-to-b active:from-white active:to-black ease-[cubic-bezier(0.4,0,0.2,1)] duration-150"><p>Ring</p></button>\n<button class="hover:scale-110 ease-linear duration-300"><p>Linear</p></button>\n<button class="hover:opacity-50 transition"><p>Default</p></button>\n<button class="duration-100 hover:duration-300 hover:scale-105 active:scale-95"><p>Own</p></button>\n',
  );
  const built = buildClassTable({
    root: process.cwd(),
    css: path.join(dir, "app.css"),
    sources: [dir],
    fonts: {},
  });
  const xs = [
    { color: "#32325d40", y: 2, blur: 5, spread: -1 },
    { color: "#0000004d", y: 1, blur: 3, spread: -1 },
  ];

  it("reads the states that a utility applies, through a custom hover variant", async () => {
    const { table, warnings } = await built;
    expect(warnings).toEqual([]);
    const attrs = resolveClasses(
      table,
      "button",
      "shadow-xs hover-xs active-md",
      base,
    ).attrs;
    const curve = { type: "easeInOut", duration: 200 };
    expect(attrs).toEqual({
      boxshadow: xs,
      hovered: {
        scale: 1.03,
        brightness: 0.125,
        boxshadow: [
          { color: "#0000001a", y: 2, blur: 3 },
          { color: "#0000001a", y: 4, blur: 6 },
        ],
        animation: curve,
      },
      pressed: {
        scale: 0.99,
        brightness: -0.125,
        boxshadow: [
          { color: "#00000012", y: 1, blur: 2, inset: true },
          { color: "#00000012", y: 2, blur: 4, inset: true },
        ],
        animation: curve,
      },
    });
  }, 60_000);

  it("composes rings and gradients in a state, and takes the curve from the timing function", async () => {
    const { table } = await built;
    const ring = resolveClasses(
      table,
      "button",
      "ring-2 hover:ring-4 active:bg-linear-to-b active:from-white active:to-black ease-[cubic-bezier(0.4,0,0.2,1)] duration-150",
      base,
    ).attrs;
    const curve = {
      type: "timingCurve",
      curve: [0.4, 0, 0.2, 1],
      duration: 150,
    };
    expect(ring).toMatchObject({
      ring: { width: 2 },
      hovered: { ring: { width: 4 }, animation: curve },
      pressed: {
        background: {
          linear: [
            { color: "#ffffff", location: 0 },
            { color: "#000000", location: 1 },
          ],
        },
        animation: curve,
      },
    });
    const linear = resolveClasses(
      table,
      "button",
      "hover:scale-110 ease-linear duration-300",
      base,
    ).attrs;
    expect(linear).toEqual({
      hovered: { scale: 1.1, animation: { type: "linear", duration: 300 } },
    });
    expect(
      resolveClasses(table, "button", "hover:opacity-50 transition", base)
        .attrs,
    ).toEqual({
      hovered: {
        opacity: 0.5,
        animation: {
          type: "timingCurve",
          curve: [0.4, 0, 0.2, 1],
          duration: 150,
        },
      },
    });
    expect(
      resolveClasses(
        table,
        "button",
        "duration-100 hover:duration-300 hover:scale-105 active:scale-95",
        base,
      ).attrs,
    ).toEqual({
      hovered: { scale: 1.05, animation: { duration: 300 } },
      pressed: { scale: 0.95, animation: { duration: 100 } },
    });
  }, 60_000);
});

describe("native Tailwind utilities", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-native-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@import "${path.resolve("src/tailwind/theme.css")}";
@utility hairline {
  border-width: hairlineWidth();
}
@utility system-label {
  color: platformColor(label);
}
@utility bad-system-color {
  color: platformColor(systemBlue);
}
`,
  );
  writeFileSync(
    path.join(dir, "Native.svelte"),
    '<sn:column class="web:p-4 ios:p-2 android:p-6 native:gap-2 tv:p-8 contrast-more:p-1 portrait:p-3 landscape:p-5 rtl:p-7 ltr:p-9 pb-safe-offset-4 pt-safe pb-safe-or-[2px] h-screen-safe hairline corner-rounded tint-red-500 elevation-md ripple-blue-500 system-label bad-system-color"></sn:column>\n',
  );
  const built = buildClassTable({
    root: process.cwd(),
    css: path.join(dir, "app.css"),
    sources: [dir],
    fonts: {},
  });

  it("reads platform, idiom, contrast, orientation, and direction conditions", async () => {
    const { table } = await built;
    expect(table.tokens["web:p-4"]?.[0]?.when).toEqual(["web"]);
    expect(table.tokens["ios:p-2"]?.[0]?.when).toEqual(["platform:ios"]);
    expect(table.tokens["android:p-6"]?.[0]?.when).toEqual([
      "platform:android",
    ]);
    expect(table.tokens["native:gap-2"]?.[0]?.when).toEqual(["native"]);
    expect(table.tokens["tv:p-8"]?.[0]?.when).toEqual(["idiom:tv"]);
    expect(table.tokens["contrast-more:p-1"]?.[0]?.when).toEqual([
      "contrast:more",
    ]);
    expect(table.tokens["portrait:p-3"]?.[0]?.when).toEqual([
      "orientation:portrait",
    ]);
    expect(table.tokens["landscape:p-5"]?.[0]?.when).toEqual([
      "orientation:landscape",
    ]);
    expect(table.tokens["rtl:p-7"]?.[0]?.when).toEqual(["rtl"]);
    expect(table.tokens["ltr:p-9"]?.[0]?.when).toEqual(["ltr"]);
  }, 60_000);

  it("keeps device-dependent values for the host to measure", async () => {
    const { table } = await built;
    expect(table.tokens["pb-safe-offset-4"]?.[0]).toMatchObject({
      dynamic: true,
      attrs: {
        padding: {
          bottom: { op: "+", args: [{ op: "insetBottom", args: [] }, 16] },
        },
      },
    });
    expect(table.tokens["pb-safe-or-[2px]"]?.[0]).toMatchObject({
      attrs: {
        padding: {
          bottom: { op: "max", args: [{ op: "insetBottom", args: [] }, 2] },
        },
      },
    });
    expect(table.tokens["pt-safe"]?.[0]).toMatchObject({
      attrs: { padding: { top: { op: "insetTop", args: [] } } },
    });
    expect(native(table.tokens["h-screen-safe"]?.[0]?.attrs)).toEqual({
      height: "infinity",
      boxsizing: "border-box",
    });
    expect(table.tokens.hairline?.[0]).toMatchObject({
      dynamic: true,
      attrs: { $borderWidth: { top: { op: "hairlineWidth", args: [] } } },
    });
  }, 60_000);

  it("maps corners, tint, and Android-only attributes", async () => {
    const { table, warnings } = await built;
    expect(table.tokens["corner-rounded"]?.[0]?.attrs).toEqual({
      cornerstyle: "circular",
    });
    expect(table.tokens["tint-red-500"]?.[0]?.attrs).toEqual({
      tint: "#fb2c36",
    });
    expect(table.tokens["elevation-md"]?.[0]).toMatchObject({
      when: ["platform:android"],
      attrs: { elevation: 6 },
    });
    expect(table.tokens["ripple-blue-500"]?.[0]).toMatchObject({
      when: ["platform:android"],
      attrs: { ripple: { color: "#2b7fff" } },
    });
    expect(warnings).toEqual([
      expect.stringMatching(
        /^Tailwind class "bad-system-color" in .*Native\.svelte isn't supported by Svelte Native: platformColor\(systemBlue\) isn't a system color this library supports\.$/,
      ),
    ]);
  }, 60_000);
});

describe("tailwind filters", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-filters-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@import "${path.resolve("src/tailwind/theme.css")}";
`,
  );
  writeFileSync(
    path.join(dir, "Filters.svelte"),
    '<sn:column class="grayscale grayscale-50 grayscale-0 saturate-150 contrast-125 invert invert-0 invert-50 hue-rotate-90 -hue-rotate-15 sepia brightness-50 backdrop-blur-xs backdrop-blur-sm backdrop-blur-md backdrop-blur-lg backdrop-blur-xl backdrop-blur-2xl backdrop-blur-none backdrop-grayscale bg-white/30 rotate-45 -rotate-45 -rotate-[30deg] rotate-none"></sn:column>\n',
  );
  it("maps color filters and backdrop blurs", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const attrs = (classes: string): Record<string, unknown> =>
      native(resolveClasses(table, "sn:column", classes, base).attrs);
    expect(attrs("grayscale")).toEqual({ grayscale: 1 });
    expect(attrs("grayscale-50")).toEqual({ grayscale: 0.5 });
    expect(attrs("grayscale grayscale-0")).toEqual({ grayscale: 0 });
    expect(attrs("saturate-150")).toEqual({ saturation: 1.5 });
    expect(attrs("contrast-125")).toEqual({ contrast: 1.25 });
    expect(attrs("invert")).toEqual({ colorinvert: true });
    expect(attrs("invert invert-0")).toEqual({ colorinvert: false });
    expect(attrs("hue-rotate-90")).toEqual({ huerotation: 90 });
    expect(attrs("brightness-50")).toEqual({ brightness: -0.5 });
    expect(attrs("grayscale contrast-125 hue-rotate-90")).toEqual({
      grayscale: 1,
      contrast: 1.25,
      huerotation: 90,
    });
    expect(attrs("backdrop-blur-xs")).toEqual({
      background: "ultraThinMaterial",
    });
    expect(attrs("backdrop-blur-sm")).toEqual({ background: "thinMaterial" });
    expect(attrs("backdrop-blur-md")).toEqual({
      background: "regularMaterial",
    });
    expect(attrs("backdrop-blur-lg")).toEqual({
      background: "regularMaterial",
    });
    expect(attrs("backdrop-blur-xl")).toEqual({ background: "thickMaterial" });
    expect(attrs("backdrop-blur-2xl")).toEqual({
      background: "ultraThickMaterial",
    });
    expect(attrs("backdrop-blur-md backdrop-blur-none")).toEqual({});
    expect(attrs("bg-white/30 backdrop-blur-md")).toEqual({
      background: "regularMaterial",
    });
    expect(attrs("bg-white/30 backdrop-blur-md backdrop-blur-none")).toEqual({
      background: "#ffffff4d",
    });
    expect(warnings).toEqual([
      expect.stringMatching(
        /^Tailwind class "invert-50" .+ only invert\(0\) or invert\(100%\)/,
      ),
      expect.stringMatching(
        /^Tailwind class "sepia" .+ sepia\(\) has no native equivalent/,
      ),
      expect.stringMatching(
        /^Tailwind class "backdrop-grayscale" .+ only blur\(\)/,
      ),
    ]);
  }, 60_000);

  it("reads negative angles", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const attrs = (classes: string): Record<string, unknown> =>
      resolveClasses(table, "sn:column", classes, base).attrs;
    expect(attrs("rotate-45")).toEqual({ rotation: 45 });
    expect(attrs("-rotate-45")).toEqual({ rotation: -45 });
    expect(attrs("-rotate-[30deg]")).toEqual({ rotation: -30 });
    expect(attrs("rotate-45 rotate-none")).toEqual({ rotation: 0 });
    expect(attrs("-hue-rotate-15")).toEqual({ huerotation: -15 });
  }, 60_000);
});

describe("tailwind layout, lengths, and containers", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-layout-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@import "${path.resolve("src/tailwind/theme.css")}";
@custom-variant md (@container (width >= 48rem));
@theme {
  --text-sm: calc(0.875rem * clamp(0.8, fontScale(), 2));
  --text-sm--line-height: calc(1.25 / 0.875);
  --font-brand: "Avenir", sans-serif;
}
`,
  );
  writeFileSync(
    path.join(dir, "Layout.svelte"),
    '<sn:column class="@container mx-auto -mt-2 mb-[env(safe-area-inset-bottom)] grid grid-cols-1 justify-items-center justify-center border-t border-x-red-500 border-b-0 focus:outline-none focus-visible:ring-2 md:p-2 @sm:p-4 @max-xs:min-w-88 justify-between decoration-2 text-balance text-pretty text-sm w-[50vw] w-[calc(10px*2)] gap-[min(4px,1vw)] rounded-[roundToNearestPixel(10px)] content-start table-fixed border-collapse ring-2 ring-red-500 drop-shadow-md"></sn:column>\n<sn:row class="@container/side flex-row grid-flow-col"></sn:row>\n<sn:column class="flex flex-col gap-2"></sn:column>\n<sn:row class="grid gap-1"></sn:row>\n<div class="grid grid-cols-[repeat(auto-fill,100px)] col-span-full w-1/2"></div>\n<sn:column class="w-40 border-2 h-full"></sn:column>\n<sn:column class="overflow-hidden overflow-visible overflow-clip rounded-lg"></sn:column>\n<p class="uppercase lowercase capitalize normal-case"></p>\n<p class="flex-1 grow grow-0 shrink-0 shrink flex-auto flex-none rounded-ss-lg rounded-ee-sm [border:2px_solid_#ff0000] [border-top:3px_solid_#000] [color:inherit]"></p>\n<p class="max-w-3xl max-w-full max-w-none text-sm leading-[normal]"></p>\n<sn:column class="shadow-md shadow-lg/20 shadow-red-500/50 inset-shadow-sm inset-ring-2 inset-ring-red-500 shadow-none [box-shadow:inset_0_0_0_1px_#fff,0_1px_2px_#000]"></sn:column>\n',
  );
  it("maps margins, stack layout, borders, and focus states", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    expect(native(table.tokens["mx-auto"]?.[0]?.attrs)).toEqual({
      margin: { leading: "auto", trailing: "auto" },
    });
    expect(table.tokens["-mt-2"]?.[0]?.attrs).toEqual({
      margin: { top: -8 },
      $layout: { "margin-top": [25, 1, -8] },
    });
    expect(table.tokens.grid?.[0]?.attrs).toEqual({
      removed: false,
      $layout: { display: [1, 2] },
    });
    expect(table.tokens["grid-flow-col"]?.[0]?.attrs).toEqual({
      $layout: { "grid-auto-flow": [47, 1] },
    });
    expect(table.tokens["justify-items-center"]?.[0]?.attrs).toEqual({
      $layout: { "justify-items": [12, 5] },
    });
    expect(native(table.tokens["border-t"]?.[1]?.attrs)).toEqual({
      $borderWidth: { top: 1 },
    });
    expect(native(table.tokens["border-x-red-500"]?.[0]?.attrs)).toEqual({
      $borderColor: "#fb2c36",
    });
    expect(
      table.tokens["focus:outline-none"]?.map((rule) => rule.attrs),
    ).toEqual([{}]);
    expect(
      table.tokens["focus-visible:ring-2"]?.map((rule) => rule.attrs),
    ).toEqual([{}]);
    expect(native(table.tokens["content-start"]?.[0]?.attrs)).toEqual({});
    expect(native(table.tokens["table-fixed"]?.[0]?.attrs)).toEqual({});
    expect(native(table.tokens["border-collapse"]?.[0]?.attrs)).toEqual({});
    expect(warnings).toEqual([
      expect.stringMatching(/^Tailwind class "decoration-2" .+/),
    ]);
  }, 60_000);

  it("compiles container queries to container conditions, not window widths", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
      ignore: ["decoration-2"],
    });
    expect(table.tokens["@container"]?.[0]?.attrs).toEqual({ container: "" });
    expect(table.tokens["@container/side"]?.at(-1)?.attrs).toEqual({
      container: "side",
    });
    expect(table.tokens["@sm:p-4"]?.[0]?.when).toEqual(["container::>=384"]);
    expect(table.tokens["@max-xs:min-w-88"]?.[0]?.when).toEqual([
      "container::<320",
    ]);
    expect(table.tokens["md:p-2"]?.[0]?.when).toEqual(["container::>=768"]);
    expect(table.breakpoints).not.toContain(320);
    expect(table.tokens["decoration-2"]?.map((rule) => rule.attrs)).toEqual([
      {},
    ]);
  }, 60_000);

  it("encodes display, direction, gaps, tracks, and placements for the layout engine", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const layout = (tag: string, classes: string): unknown =>
      resolveClasses(table, tag, classes, base).attrs.boxstyle;
    expect(resolveClasses(table, "sn:row", "grid gap-1", base).attrs).toEqual({
      boxstyle: [1, 2, 41, 1, 4, 42, 1, 4],
    });
    expect(layout("sn:column", "flex")).toEqual([1, 1]);
    expect(layout("sn:column", "flex flex-col gap-2")).toEqual([
      1, 1, 6, 1, 41, 1, 8, 42, 1, 8,
    ]);
    expect(
      layout("div", "grid grid-cols-[repeat(auto-fill,100px)] col-span-full"),
    ).toEqual([1, 2, 44, 1, 1, -1, 1, 1, 100, 1, 100, 50, 1, 1, 51, 1, -1]);
    expect(layout("div", "flex-1")).toEqual([14, 1, 15, 1, 16, 2, 0]);
    expect(layout("div", "w-1/2 mx-auto")).toEqual([
      19, 2, 0.5, 26, 0, 0, 28, 0, 0,
    ]);
  }, 60_000);

  it("grows and keeps flex items along the parent stack, whatever the element", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    for (const element of ["p", "sn:row", "sn:column", "img"]) {
      expect(
        native(resolveClasses(table, element, "flex-1", base).attrs),
      ).toEqual({ grow: true });
      expect(
        native(resolveClasses(table, element, "grow", base).attrs),
      ).toEqual({ grow: true });
      expect(
        native(resolveClasses(table, element, "shrink-0", base).attrs),
      ).toEqual({ shrink: false });
    }
    expect(
      native(resolveClasses(table, "p", "flex-1 grow-0", base).attrs),
    ).toEqual({ grow: false });
    expect(native(resolveClasses(table, "p", "flex-auto", base).attrs)).toEqual(
      { grow: true },
    );
    expect(native(resolveClasses(table, "p", "flex-none", base).attrs)).toEqual(
      { grow: false, shrink: false },
    );
    expect(native(resolveClasses(table, "p", "shrink", base).attrs)).toEqual({
      shrink: true,
    });
    expect(
      native(
        resolveClasses(table, "p", "rounded-ss-lg rounded-ee-sm", base).attrs,
      ),
    ).toEqual({ clipshape: { topLeading: 8, bottomTrailing: 4 } });
    expect(
      native(
        resolveClasses(table, "p", "[border:2px_solid_#ff0000]", base).attrs,
      ),
    ).toEqual({
      border: {
        width: { top: 2, leading: 2, bottom: 2, trailing: 2 },
        color: "#ff0000",
      },
    });
    expect(
      native(
        resolveClasses(table, "p", "[border-top:3px_solid_#000]", base).attrs,
      ),
    ).toEqual({ border: { width: { top: 3 }, color: "#000000" } });
    expect(table.tokens["[color:inherit]"]).toMatchObject([{ attrs: {} }]);
  }, 60_000);

  it("sizes with border-box and draws rings and shadows without layout space", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    expect(
      native(resolveClasses(table, "sn:column", "w-40 border-2", base).attrs),
    ).toMatchObject({
      width: 160,
      boxsizing: "border-box",
      border: { width: { top: 2, leading: 2, bottom: 2, trailing: 2 } },
    });
    expect(
      native(resolveClasses(table, "sn:column", "h-full", base).attrs),
    ).toEqual({ height: "infinity", boxsizing: "border-box" });
    expect(
      native(
        resolveClasses(table, "sn:column", "ring-2 ring-red-500", base).attrs,
      ),
    ).toEqual({ ring: { width: 2, color: "#fb2c36" } });
    expect(
      native(resolveClasses(table, "p", "max-w-3xl max-w-full", base).attrs),
    ).toEqual({ boxsizing: "border-box" });
    expect(
      native(resolveClasses(table, "p", "max-w-none", base).attrs),
    ).toEqual({});
    expect(
      native(
        resolveClasses(table, "p", "text-sm leading-[normal]", base).attrs,
      ),
    ).toEqual({ size: 14 });
    expect(
      native(resolveClasses(table, "sn:column", "ring-2", base).attrs),
    ).toEqual({ ring: { width: 2 } });
    expect(
      native(resolveClasses(table, "sn:column", "drop-shadow-md", base).attrs),
    ).toMatchObject({ shadow: { radius: 3, y: 3 } });
    const shadow = (classes: string): unknown =>
      resolveClasses(table, "sn:column", classes, base).attrs.boxshadow;
    expect(shadow("shadow-md")).toEqual([
      { color: "#0000001a", y: 4, blur: 6, spread: -1 },
      { color: "#0000001a", y: 2, blur: 4, spread: -2 },
    ]);
    expect(shadow("shadow-lg/20")).toEqual([
      { color: "#00000033", y: 10, blur: 15, spread: -3 },
      { color: "#00000033", y: 4, blur: 6, spread: -4 },
    ]);
    expect(shadow("shadow-lg/20 shadow-red-500/50")).toEqual([
      { color: "#fb2c361a", y: 10, blur: 15, spread: -3 },
      { color: "#fb2c361a", y: 4, blur: 6, spread: -4 },
    ]);
    expect(
      shadow("shadow-md inset-shadow-sm inset-ring-2 inset-ring-red-500"),
    ).toEqual([
      { color: "#0000000d", y: 2, blur: 4, inset: true },
      { color: "#fb2c36", spread: 2, inset: true },
      { color: "#0000001a", y: 4, blur: 6, spread: -1 },
      { color: "#0000001a", y: 2, blur: 4, spread: -2 },
    ]);
    expect(shadow("inset-shadow-sm shadow-md shadow-none")).toEqual([
      { color: "#0000000d", y: 2, blur: 4, inset: true },
    ]);
    expect(shadow("shadow-md shadow-none")).toBe(false);
    expect(shadow("[box-shadow:inset_0_0_0_1px_#fff,0_1px_2px_#000]")).toEqual([
      { color: "#ffffff", spread: 1, inset: true },
      { color: "#000000", y: 1, blur: 2 },
    ]);
    expect(warnings).toEqual([
      expect.stringMatching(/^Tailwind class "decoration-2" .+/),
    ]);
  }, 60_000);

  it("clips with overflow-hidden and overflow-clip", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const attrs = (classes: string): Record<string, unknown> =>
      native(resolveClasses(table, "sn:column", classes, base).attrs);
    expect(attrs("overflow-hidden")).toEqual({ clipped: true });
    expect(attrs("overflow-clip")).toEqual({ clipped: true });
    expect(attrs("overflow-hidden overflow-visible")).toEqual({
      clipped: false,
    });
    expect(attrs("rounded-lg overflow-hidden")).toEqual({
      radius: 8,
      clipped: true,
    });
  }, 60_000);

  it("maps text-transform to textcase", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
    });
    const attrs = (classes: string): Record<string, unknown> =>
      resolveClasses(table, "p", classes, base).attrs;
    expect(attrs("uppercase")).toEqual({ textcase: "uppercase" });
    expect(attrs("lowercase")).toEqual({ textcase: "lowercase" });
    expect(attrs("capitalize")).toEqual({ textcase: "capitalize" });
    expect(attrs("normal-case")).toEqual({ textcase: "none" });
  }, 60_000);

  it("keeps static lengths static and marks runtime expressions dynamic", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
      ignore: [],
    });
    expect(
      table.tokens["w-[calc(10px*2)]"]?.map((rule) => native(rule.attrs)),
    ).toEqual([{ width: 20, boxsizing: "border-box" }]);
    expect(table.tokens["w-[50vw]"]?.[0]).toMatchObject({
      dynamic: true,
      attrs: {
        width: { op: "*", args: [0.5, { op: "viewportWidth", args: [] }] },
      },
    });
    expect(table.tokens["text-sm"]?.at(-1)).toMatchObject({
      dynamic: true,
      attrs: { linebox: { op: "*" } },
    });
    expect(
      table.tokens["rounded-[roundToNearestPixel(10px)]"]?.[0]?.attrs,
    ).toEqual({ radius: { op: "roundToNearestPixel", args: [10] } });
  }, 60_000);

  it("resolves expressions, container conditions, and text balance at runtime", async () => {
    const { table } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
      ignore: [],
    });
    const scaled = resolveClasses(table, "p", "text-sm", {
      ...base,
      fontScale: 2,
    });
    expect(scaled.attrs.size).toBe(28);
    expect(scaled.attrs.linebox as number).toBeCloseTo(40);
    const fixed = resolveClasses(table, "p", "text-sm", base);
    expect(fixed.attrs.size).toBe(14);
    expect(fixed.attrs.linebox as number).toBeCloseTo(20);
    const boxqueries = [
      {
        when: ["container::>=384"],
        style: [29, 1, 16, 30, 1, 16, 31, 1, 16, 32, 1, 16],
      },
    ];
    const wide = resolveClasses(table, "sn:column", "@sm:p-4", {
      ...base,
      containers: { "": 500 },
    }).attrs;
    expect(native(wide)).toEqual({
      padding: { top: 16, leading: 16, bottom: 16, trailing: 16 },
    });
    expect(wide.boxqueries).toEqual(boxqueries);
    expect(
      resolveClasses(table, "sn:column", "@sm:p-4", {
        ...base,
        containers: { "": 300 },
      }).attrs,
    ).toEqual({ boxqueries });
    expect(resolveClasses(table, "p", "text-balance", base).attrs).toEqual({
      balanced: true,
    });
    expect(resolveClasses(table, "p", "text-pretty", base).attrs).toEqual({});
  }, 60_000);

  it("turns an ignored class into a no-op at runtime, even when it has a mapping", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: {},
      ignore: ["@sm:p-*"],
    });
    const resolved = resolveClasses(table, "sn:column", "@sm:p-4", {
      ...base,
      containers: { "": 500 },
    });
    expect(resolved.attrs).toEqual({});
    expect(resolved.unmatched).toEqual([]);
    expect(warnings.some((warning) => warning.includes("@sm:p-4"))).toBe(false);
  }, 60_000);
});

describe("tailwind font families", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sveltenative-fonts-"));
  writeFileSync(
    path.join(dir, "app.css"),
    `@import "tailwindcss";
@import "${path.resolve("src/tailwind/theme.css")}";
@theme {
  --font-brand: "Avenir", sans-serif;
}
`,
  );
  writeFileSync(path.join(dir, "Fonts.svelte"), '<p class="font-brand"></p>\n');

  it("maps a theme font by its first family name", async () => {
    const { table, warnings } = await buildClassTable({
      root: process.cwd(),
      css: path.join(dir, "app.css"),
      sources: [dir],
      fonts: { Avenir: "Avenir-Medium" },
    });
    expect(table.tokens["font-brand"]?.[0]?.attrs).toEqual({
      fontname: "Avenir-Medium",
    });
    expect(warnings).toEqual([]);
  }, 60_000);
});

describe("tailwind value functions", () => {
  it("returns the minimum of clamp() when its bounds are inverted, as CSS does", () => {
    expect(arithmetic("clamp", [16, 10, 4])).toBe(16);
    expect(arithmetic("clamp", [0, 10, 4])).toBe(4);
    expect(arithmetic("clamp", [0, 2, 4])).toBe(2);
  });

  it("scales the alpha of a color-mix whose weights sum to less than 100%", () => {
    expect(
      parseColor("color-mix(in srgb, #ff0000 30%, #0000ff 30%)"),
    ).toMatchObject({ a: 0.6 });
    expect(parseColor("color-mix(in srgb, #ff0000, #0000ff)")).toMatchObject({
      a: 1,
    });
  });

  it("reads a calc() weight in color-mix and rejects colors it can't parse", () => {
    expect(
      toHex(
        parseColor("color-mix(in srgb, #ff0000 calc(1 * 30%), #0000)") as Rgba,
      ),
    ).toBe("#ff00004d");
    expect(
      toHex(
        parseColor("color-mix(\n  in srgb,\n  #ff0000,\n  #0000ff\n)") as Rgba,
      ),
    ).toBe("#800080");
    expect(() => parseColor("oklch(98% 0 0) calc(1 * 30%)")).toThrow(
      Unsupported,
    );
    expect(() => toHex({ r: NaN, g: 0, b: 0, a: 1 })).toThrow(Unsupported);
  });
});
