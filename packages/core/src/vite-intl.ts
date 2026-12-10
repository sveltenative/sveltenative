import type { Plugin } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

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
const RUNTIME = fileURLToPath(new URL(`intl${EXT}`, import.meta.url));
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

export async function intlSource(requested: Array<string>): Promise<string> {
  const locales = requested.includes("en") ? requested : [...requested, "en"];
  const require = createRequire(import.meta.url);
  const lines = [
    `import { installIntl } from ${JSON.stringify(RUNTIME)};`,
    `const locales = ${JSON.stringify(locales)};`,
    "const needs = (check) => { const isNeeded = (value) => value !== undefined && value !== false; return isNeeded(check()) || locales.some((locale) => isNeeded(check(locale))); };",
  ];
  const entries = await Promise.all(
    SPECS.map(async (spec, index) => {
      const polyfill = require.resolve(
        `@formatjs/${spec.pkg}/polyfill-force.js`,
      );
      const directory = path.dirname(polyfill);
      lines.push(
        `import { shouldPolyfill as check${index} } from ${JSON.stringify(require.resolve(`@formatjs/${spec.pkg}/should-polyfill.js`))};`,
      );
      const scripts = [await standalone(polyfill)];
      if (spec.hasData)
        for (const locale of locales) {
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
  lines.push(`installIntl([\n${entries.join(",\n")}\n], locales);`);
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
