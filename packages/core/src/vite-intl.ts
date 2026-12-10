import type { Plugin } from "vite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build, normalizePath } from "vite";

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

export async function intlSource(requested: Array<string>): Promise<string> {
  const locales = requested.includes("en") ? requested : [...requested, "en"];
  const require = createRequire(import.meta.url);
  const lines = [
    `import { installIntl } from ${JSON.stringify(RUNTIME)};`,
    `const locales = ${JSON.stringify(locales)};`,
    "const device = globalThis.__sveltenative?.languages ?? [];",
    "const needs = (check) => { const isNeeded = (value) => value !== undefined && value !== false; return isNeeded(check()) || [...locales, ...device].some((locale) => { try { return isNeeded(check(locale)); } catch { return true; } }); };",
  ];
  const entries = await Promise.all(
    SPECS.map(async (spec, index) => {
      const polyfill = require.resolve(
        `@formatjs/${spec.pkg}/polyfill-force.js`,
      );
      const directory = path.dirname(polyfill);
      lines.push(
        `import { shouldPolyfill as check${index} } from ${JSON.stringify(normalizePath(require.resolve(`@formatjs/${spec.pkg}/should-polyfill.js`)))};`,
      );
      const scripts = [await standalone(polyfill)];
      const dataLocales = spec.name === "DateTimeFormat" ? ["en"] : locales;
      if (spec.hasData)
        for (const locale of dataLocales) {
          const file = dataFile(directory, locale);
          if (file != null) scripts.push(readFileSync(file, "utf8"));
        }
      if (spec.name === "DateTimeFormat")
        scripts.push(
          readFileSync(path.join(directory, "add-all-tz.js"), "utf8"),
        );
      const triggers = (spec.triggers ?? []).map((trigger) => {
        const dot = trigger.lastIndexOf(".");
        return `[${trigger.slice(0, dot)}, ${JSON.stringify(trigger.slice(dot + 1))}]`;
      });
      const condition =
        spec.scope === "function"
          ? `typeof Intl.${spec.name} !== "function"`
          : `needs(check${index})`;
      return `{ name: ${JSON.stringify(spec.name)}, isNeeded: ${condition}, after: ${JSON.stringify(spec.after)}, triggers: [${triggers.join(", ")}], run: [${scripts.map((script) => `() => {\n${script}\n}`).join(",\n")}] }`;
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
  lines.push(
    `const tables = { regional: ${JSON.stringify(regional)}, plurals: () => (${pluralTable(directoryOf("intl-pluralrules"))}), dayPeriods: () => (${dayPeriodTable(directoryOf("intl-datetimeformat"))}) };`,
    `installIntl([\n${entries.join(",\n")}\n], tables);`,
  );
  return lines.join("\n");
}

export function intlPolyfills(options: IntlOptions = {}): Plugin {
  let source: Promise<string> | null = null;
  let root = "";
  return {
    name: "sveltenative:intl",
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === INTL_MODULE ? RESOLVED : null;
    },
    async load(id) {
      if (id !== RESOLVED) return null;
      if (options === false) return "";
      source ??= intlSource(options.locales ?? appLocales(root));
      return source;
    },
  };
}
