import type { Plugin } from "vite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build, normalizePath } from "vite";
import { GAP_DIRECTORY, gapFiles, numberingSystems } from "./vite-intl-gaps.ts";

export type IntlOptions = false | { locales?: Array<string> };

type Spec = {
  name: string;
  scope: "constructor" | "function";
  pkg: string;
  after: Array<string>;
  hasData: boolean;
  triggers?: Array<string>;
};

export const INTL_MODULE = "virtual:sveltenative/intl";
const RESOLVED = `\0${INTL_MODULE}`;
const EXT = path.extname(import.meta.filename);
const RUNTIME = normalizePath(
  fileURLToPath(new URL(`intl${EXT}`, import.meta.url)),
);
const HOSTED = new Set([
  "NumberFormat",
  "RelativeTimeFormat",
  "ListFormat",
  "DisplayNames",
]);
const SPECS: Array<Spec> = [
  {
    name: "Locale",
    scope: "constructor",
    pkg: "intl-locale",
    after: [],
    hasData: false,
  },
  {
    name: "PluralRules",
    scope: "constructor",
    pkg: "intl-pluralrules",
    after: ["Locale"],
    hasData: true,
  },
  {
    name: "NumberFormat",
    scope: "constructor",
    pkg: "intl-numberformat",
    after: ["Locale", "PluralRules"],
    hasData: true,
    triggers: ["Number.prototype.toLocaleString"],
  },
  {
    name: "DateTimeFormat",
    scope: "constructor",
    pkg: "intl-datetimeformat",
    after: ["Locale"],
    hasData: true,
    triggers: [
      "Date.prototype.toLocaleString",
      "Date.prototype.toLocaleDateString",
      "Date.prototype.toLocaleTimeString",
    ],
  },
  {
    name: "RelativeTimeFormat",
    scope: "constructor",
    pkg: "intl-relativetimeformat",
    after: ["Locale", "PluralRules", "NumberFormat"],
    hasData: true,
  },
  {
    name: "ListFormat",
    scope: "constructor",
    pkg: "intl-listformat",
    after: ["Locale"],
    hasData: true,
  },
  {
    name: "DisplayNames",
    scope: "constructor",
    pkg: "intl-displaynames",
    after: ["Locale"],
    hasData: true,
  },
  {
    name: "Segmenter",
    scope: "constructor",
    pkg: "intl-segmenter",
    after: ["Locale"],
    hasData: false,
  },
  {
    name: "DurationFormat",
    scope: "constructor",
    pkg: "intl-durationformat",
    after: ["Locale", "PluralRules", "NumberFormat", "ListFormat"],
    hasData: false,
  },
  {
    name: "supportedValuesOf",
    scope: "function",
    pkg: "intl-enumerator",
    after: [],
    hasData: false,
  },
];

function appLocales(root: string): Array<string> {
  const settings = path.join(root, "project.inlang", "settings.json");
  if (!existsSync(settings)) return ["en"];
  const { locales } = JSON.parse(readFileSync(settings, "utf8")) as {
    locales?: Array<string>;
  };
  return locales != null && locales.length > 0 ? locales : ["en"];
}

function dataFile(directory: string, locale: string): string | null {
  for (const candidate of [locale, locale.split("-", 1)[0] ?? locale]) {
    const file = path.join(directory, "locale-data", `${candidate}.js`);
    if (existsSync(file)) return file;
  }
  return null;
}

async function standalone(file: string): Promise<string> {
  const output = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry: file, formats: ["iife"], name: "__sveltenative_intl" },
      rolldownOptions: { output: { strict: true } },
    },
  });
  const results = Array.isArray(output) ? output : [output];
  for (const result of results)
    if ("output" in result)
      for (const chunk of result.output)
        if (chunk.type === "chunk") return chunk.code;
  throw new Error(`could not bundle ${file}`);
}

function localeFiles(directory: string): Array<[string, string]> {
  const folder = path.join(directory, "locale-data");
  return readdirSync(folder)
    .filter((file) => file.endsWith(".js"))
    .map((file) => [
      file.slice(0, -3),
      readFileSync(path.join(folder, file), "utf8"),
    ]);
}

function grouped(values: Array<[string, string]>): {
  entries: Array<string>;
  locales: Record<string, number>;
} {
  const index = new Map<string, number>();
  const locales: Record<string, number> = {};
  for (const [locale, value] of values) {
    let at = index.get(value);
    if (at == null) {
      at = index.size;
      index.set(value, at);
    }
    locales[locale] = at;
  }
  return { entries: [...index.keys()], locales };
}

function pluralTable(directory: string): string {
  const values: Array<[string, string]> = [];
  for (const [locale, script] of localeFiles(directory)) {
    const added: Array<{
      data: { categories: unknown; fn: () => string; pluralRanges: unknown };
    }> = [];
    runInNewContext(script, {
      Intl: {
        PluralRules: {
          __addLocaleData: (entry: (typeof added)[number]) => {
            added.push(entry);
          },
        },
      },
      globalThis: {},
    });
    const [entry] = added;
    if (entry == null) continue;
    const { categories, fn, pluralRanges } = entry.data;
    values.push([
      locale,
      `{ categories: ${JSON.stringify(categories)}, pluralRanges: ${JSON.stringify(pluralRanges)}, fn: ${fn.toString()} }`,
    ]);
  }
  const { entries, locales } = grouped(values);
  return `{ entries: [${entries.join(",\n")}], locales: ${JSON.stringify(locales)} }`;
}

function dayPeriodTable(directory: string): string {
  const values: Array<[string, string]> = [];
  for (const [locale, script] of localeFiles(directory)) {
    const found = /\\"dayPeriodRules\\":(\[[^\]]*\])/.exec(script)?.[1];
    if (found != null)
      values.push([locale, JSON.parse(`"${found}"`) as string]);
  }
  const { entries, locales } = grouped(values);
  return `{ entries: [${entries.join(",")}], locales: ${JSON.stringify(locales)} }`;
}

const gapCache = new Map<string, string>();

function gaps(): Map<string, string> {
  if (gapCache.size === 0)
    for (const [locale, source] of gapFiles()) gapCache.set(locale, source);
  return gapCache;
}

type Sources = { specs: string; imports: Array<string>; payload: string };

const cache = new Map<string, Promise<Sources>>();

async function sources(
  requested: Array<string>,
  isHosted: boolean,
): Promise<Sources> {
  const key = JSON.stringify([requested, isHosted]);
  let found = cache.get(key);
  if (found == null) {
    found = collect(requested, isHosted);
    cache.set(key, found);
  }
  return found;
}

function zoneNames(directory: string): Array<string> {
  const zones: Array<string> = [];
  runInNewContext(readFileSync(path.join(directory, "add-all-tz.js"), "utf8"), {
    Intl: {
      DateTimeFormat: {
        __addTZData: (data: { zones: Array<string> }) => {
          zones.push(...data.zones);
        },
      },
    },
  });
  return zones.map((zone) => zone.split("|", 1)[0] ?? zone);
}

function dataLocalesOf(
  name: string,
  locales: Array<string>,
  isHosted: boolean,
): Array<string> {
  const isDates = name === "DateTimeFormat";
  if (isHosted && (isDates || HOSTED.has(name))) return [];
  return isDates ? ["en"] : locales;
}

async function collect(
  requested: Array<string>,
  isHosted: boolean,
): Promise<Sources> {
  const locales = requested.includes("en") ? requested : [...requested, "en"];
  const require = createRequire(import.meta.url);
  const imports: Array<string> = [];
  const specs: Array<string> = [];
  const checks: Array<string> = [];
  const runs = await Promise.all(
    SPECS.map(async (spec, index) => {
      const polyfill = require.resolve(
        `@formatjs/${spec.pkg}/polyfill-force.js`,
      );
      const directory = path.dirname(polyfill);
      const scripts = [
        isHosted
          ? `require(${JSON.stringify(normalizePath(polyfill))});`
          : await standalone(polyfill),
      ];
      const isDates = spec.name === "DateTimeFormat";
      const dataLocales = dataLocalesOf(spec.name, locales, isHosted);
      if (spec.hasData)
        for (const locale of dataLocales) {
          const file = dataFile(directory, locale);
          if (file != null) scripts.push(readFileSync(file, "utf8"));
        }
      if (isDates && !isHosted)
        scripts.push(
          readFileSync(path.join(directory, "add-all-tz.js"), "utf8"),
        );
      const triggers = (spec.triggers ?? []).map((trigger) => {
        const dot = trigger.lastIndexOf(".");
        return `[${trigger.slice(0, dot)}, ${JSON.stringify(trigger.slice(dot + 1))}]`;
      });
      const stubbed =
        spec.scope === "function"
          ? `typeof Intl.${spec.name} !== "function"`
          : "true";
      specs.push(
        `{ name: ${JSON.stringify(spec.name)}, isStubbed: ${stubbed}, after: ${JSON.stringify(spec.after)}, triggers: [${triggers.join(", ")}] }`,
      );
      if (spec.scope === "function")
        checks.push(`${JSON.stringify(spec.name)}: () => true`);
      else {
        imports.push(
          `import { shouldPolyfill as check${index} } from ${JSON.stringify(normalizePath(require.resolve(`@formatjs/${spec.pkg}/should-polyfill.js`)))};`,
        );
        checks.push(`${JSON.stringify(spec.name)}: () => needs(check${index})`);
      }
      return `${JSON.stringify(spec.name)}: [${scripts.map((script) => `() => {\n${script}\n}`).join(",\n")}]`;
    }),
  );
  const directoryOf = (pkg: string): string =>
    path.dirname(require.resolve(`@formatjs/${pkg}/polyfill-force.js`));
  const languages = new Set(locales.map((locale) => locale.split("-", 1)[0]));
  const regional = readdirSync(
    path.join(directoryOf("intl-datetimeformat"), "locale-data"),
  )
    .filter((file) => file.endsWith(".js"))
    .map((file) => file.slice(0, -3))
    .filter(
      (locale) =>
        !locales.includes(locale) && languages.has(locale.split("-", 1)[0]),
    );
  const needs = `const locales = ${JSON.stringify(locales)};\nconst needs = (check) => { const isNeeded = (value) => value !== undefined && value !== false; const device = globalThis.__sveltenative?.languages ?? []; return isNeeded(check()) || [...locales, ...device].some((locale) => { try { return isNeeded(check(locale)); } catch { return true; } }); };`;
  return {
    specs: `[\n${specs.join(",\n")}\n]`,
    imports,
    payload: `${needs}\nconst payload = { checks: { ${checks.join(", ")} }, runs: {\n${runs.join(",\n")}\n}, tables: { regional: ${JSON.stringify(regional)}, gaps: ${JSON.stringify([...gaps().keys()])}, numberingSystems: ${JSON.stringify(numberingSystems())}, zones: ${JSON.stringify(zoneNames(directoryOf("intl-datetimeformat")))}, plurals: () => (${pluralTable(directoryOf("intl-pluralrules"))}), dayPeriods: () => (${dayPeriodTable(directoryOf("intl-datetimeformat"))}) } };`,
  };
}

const RUNTIME_IMPORT = `import { installIntl } from ${JSON.stringify(RUNTIME)};`;

export async function intlSource(requested: Array<string>): Promise<string> {
  const { specs, imports, payload } = await sources(requested, false);
  return [
    RUNTIME_IMPORT,
    ...imports,
    payload,
    `installIntl(${specs}, () => payload);`,
  ].join("\n");
}

const INTL_SCRIPT = "intl.js";
const LAZY = "\0sveltenative:intl-lazy";

async function lazyScript(
  requested: Array<string>,
  target: string,
): Promise<string> {
  const { imports, payload } = await sources(requested, true);
  const source = [
    ...imports,
    payload,
    `globalThis.__sveltenativeIntl = payload;`,
  ].join("\n");
  const output = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "sveltenative:intl-lazy",
        resolveId: (id) => (id === LAZY ? id : null),
        load: (id) => (id === LAZY ? source : null),
      },
    ],
    build: {
      write: false,
      target,
      minify: true,
      rolldownOptions: {
        input: LAZY,
        output: { format: "iife", strict: true, codeSplitting: false },
      },
    },
  });
  const results = Array.isArray(output) ? output : [output];
  for (const result of results)
    if ("output" in result)
      for (const chunk of result.output)
        if (chunk.type === "chunk") return chunk.code;
  throw new Error("the Intl polyfills did not build");
}

async function stubSource(requested: Array<string>): Promise<string> {
  const { specs } = await sources(requested, true);
  return [
    RUNTIME_IMPORT,
    `installIntl(${specs}, () => { globalThis.__sveltenative?.load?.(new URL(${JSON.stringify(`/${INTL_SCRIPT}`)}, location.href).href); return globalThis.__sveltenativeIntl; });`,
  ].join("\n");
}

export function intlPolyfills(
  options: IntlOptions = {},
  target = "es2017",
): Plugin {
  let isBuild = false;
  let isLoaded = false;
  let root = "";
  const locales = (): Array<string> => {
    if (options === false) return [];
    return options.locales ?? appLocales(root);
  };
  return {
    name: "sveltenative:intl",
    configResolved(config) {
      root = config.root;
      isBuild = config.command === "build";
    },
    buildStart() {
      isLoaded = false;
    },
    resolveId(id) {
      return id === INTL_MODULE ? RESOLVED : null;
    },
    async load(id) {
      if (id !== RESOLVED) return null;
      if (options === false) return "";
      isLoaded = true;
      return isBuild ? stubSource(locales()) : intlSource(locales());
    },
    configureServer(server) {
      server.middlewares.use(
        `/${GAP_DIRECTORY}/`,
        (request, response, next) => {
          const locale = /^\/([\w-]+)\.js$/u.exec(request.url ?? "")?.[1];
          const source = locale == null ? undefined : gaps().get(locale);
          if (source == null) {
            next();
            return;
          }
          response.setHeader("content-type", "text/javascript; charset=utf-8");
          response.end(source);
        },
      );
    },
    async generateBundle() {
      if (!isBuild || !isLoaded) return;
      this.emitFile({
        type: "asset",
        fileName: INTL_SCRIPT,
        source: await lazyScript(locales(), target),
      });
      for (const [locale, source] of gaps())
        this.emitFile({
          type: "asset",
          fileName: `${GAP_DIRECTORY}/${locale}.js`,
          source,
        });
    },
  };
}
