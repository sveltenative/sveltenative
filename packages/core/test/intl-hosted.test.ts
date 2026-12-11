import { Buffer } from "node:buffer";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { inflateRawSync } from "node:zlib";
import { expect, it } from "vitest";
import { intlSource } from "#vite-intl";
import { gapPack } from "#vite-intl-gaps";

type Tree = Record<string, unknown>;

const require = createRequire(import.meta.url);

const APIS = [
  "NumberFormat",
  "RelativeTimeFormat",
  "ListFormat",
  "DisplayNames",
  "PluralRules",
] as const;

const FOUNDATION_UNITS = new Set([
  "kilometer",
  "kilometer-per-hour",
  "hour",
  "byte",
  "celsius",
]);

const LOCALES = ["de-DE", "ru-RU", "ar-EG", "ja-JP", "en-GB", "fr-CA"];

function raw(pkg: string, locale: string): Tree | undefined {
  const directory = path.dirname(
    require.resolve(`@formatjs/${pkg}/polyfill-force.js`),
  );
  for (const candidate of [locale, locale.split("-", 1)[0] ?? locale]) {
    let data: Tree | undefined;
    try {
      runInNewContext(
        readFileSync(
          path.join(directory, "locale-data", `${candidate}.js`),
          "utf8",
        ),
        {
          Intl: new Proxy(
            {},
            {
              get: () => ({
                __addLocaleData: (entry: { data: Tree }) => {
                  data = entry.data;
                },
              }),
            },
          ),
          globalThis: {},
        },
      );
    } catch {
      continue;
    }
    if (data != null) return data;
  }
  return undefined;
}

function tree(value: unknown): Tree {
  return typeof value === "object" && value != null ? (value as Tree) : {};
}

function without(value: Tree, keys: Array<string>): Tree {
  const out = { ...value };
  for (const key of keys) Reflect.deleteProperty(out, key);
  return out;
}

function numberFacts(data: Tree, nu: string | undefined): unknown {
  const numbers = tree(data.numbers);
  const system = nu ?? String((numbers.nu as Array<string>)[0]);
  const symbols = tree(tree(numbers.symbols)[system]);
  if (Object.keys(symbols).length === 0) return null;
  const decimal = tree(tree(numbers.decimal)[system]);
  const currency = tree(tree(numbers.currency)[system]);
  return {
    nu: system,
    symbols: without(symbols, [
      "approximatelySign",
      "rangeSign",
      "superscriptingExponent",
    ]),
    decimal: decimal.standard,
    short: decimal.short,
    percent: tree(numbers.percent)[system],
    currency: currency.standard,
    accounting: currency.accounting,
    unitPattern: currency.unitPattern,
    minimumGroupingDigits: numbers.minimumGroupingDigits,
  };
}

function json(value: unknown): string {
  return value === undefined ? "" : JSON.stringify(value);
}

function relativeFacts(tag: string): string {
  const data = raw("intl-relativetimeformat", tag);
  if (data == null) return "";
  const numbers = tree(raw("intl-numberformat", tag)?.numbers);
  const out: Tree = { nu: (numbers.nu as Array<string> | undefined)?.[0] };
  for (const [key, value] of Object.entries(data)) {
    if (key === "nu" || key.startsWith("quarter")) continue;
    const entry = { ...tree(value) };
    if (tag.startsWith("ru"))
      for (const direction of ["future", "past"])
        entry[direction] = without(tree(entry[direction]), ["other"]);
    out[key] = entry;
  }
  return json(out);
}

function nameFacts(tag: string, parsed: Tree): string {
  const data = raw("intl-displaynames", tag);
  if (data == null) return "";
  if (parsed.type == null) return "{}";
  const code = String(parsed.code);
  if (parsed.style !== "long" || parsed.type === "dateTimeField") return "";
  const types = tree(data.types);
  if (parsed.type !== "language")
    return json(at(types, String(parsed.type), "long", code) ?? null);
  return code.includes("-")
    ? ""
    : json(at(types, "language", "standard", "long", code) ?? null);
}

const FOUNDATION: Record<string, (tag: string, parsed: Tree) => string> = {
  ListFormat: (tag) => {
    const data = raw("intl-listformat", tag);
    return data == null ? "" : json(without(data, ["unit"]));
  },
  RelativeTimeFormat: relativeFacts,
  NumberFormat: (tag, parsed) => {
    const data = raw("intl-numberformat", tag);
    return data == null
      ? ""
      : json(numberFacts(data, parsed.nu as string | undefined) ?? undefined);
  },
  currency: (tag, parsed) => {
    const data = raw("intl-numberformat", tag);
    const currency = tree(tree(data?.currencies)[String(parsed.code)]);
    return Object.keys(currency).length === 0 ? "" : json(currency);
  },
  unit: (tag, parsed) => {
    const unit = String(parsed.unit);
    if (!FOUNDATION_UNITS.has(unit)) return "";
    const data = raw("intl-numberformat", tag);
    const found = tree(tree(tree(data?.units).simple)[unit]);
    return json(without(found, ["perUnit"]));
  },
  DisplayNames: nameFacts,
};

function foundationHost(kind: string, tag: string, request: string): string {
  return FOUNDATION[kind]?.(tag, JSON.parse(request) as Tree) ?? "";
}

function at(value: unknown, ...keys: Array<string>): unknown {
  let current = value;
  for (const key of keys) current = tree(current)[key];
  return current;
}

function probes(locale: string): Array<string> {
  const out: Array<string> = [];
  const attempt = (run: () => string): void => {
    try {
      out.push(run());
    } catch (error) {
      out.push(`error ${String(error)}`);
    }
  };
  const numbers: Array<[number, Intl.NumberFormatOptions]> = [
    [-1_234_567.891, {}],
    [0.256, { style: "percent" }],
    [1234.5, { style: "currency", currency: "EUR" }],
    [1234.5, { style: "currency", currency: "USD", currencyDisplay: "name" }],
    [1, { style: "currency", currency: "USD", currencyDisplay: "name" }],
    [
      -12.5,
      { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" },
    ],
    [-12.5, { style: "currency", currency: "JPY", currencySign: "accounting" }],
    [1_534_000, { notation: "compact" }],
    [1_534_000, { notation: "compact", compactDisplay: "long" }],
    [2000, { notation: "compact", compactDisplay: "long" }],
    [12, { style: "unit", unit: "kilometer", unitDisplay: "long" }],
    [3, { style: "unit", unit: "day", unitDisplay: "narrow" }],
    [21, { style: "unit", unit: "percent" }],
    [5, { style: "unit", unit: "kilometer-per-hour" }],
    [5, { style: "unit", unit: "byte-per-hour", unitDisplay: "long" }],
    [12_345.678, { notation: "scientific" }],
    [1234, { numberingSystem: "arab" }],
    [5, { signDisplay: "always" }],
  ];
  for (const [value, options] of numbers)
    attempt(() => new Intl.NumberFormat(locale, options).format(value));
  attempt(() => new Intl.NumberFormat(locale).formatRange(3, 5));
  attempt(() =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).formatRange(
      2.9,
      3.1,
    ),
  );
  attempt(() => (1234.5).toLocaleString(locale));
  for (const style of ["long", "short", "narrow"] as const)
    for (const [value, unit] of [
      [-1, "day"],
      [2, "day"],
      [1.5, "day"],
      [5, "hour"],
      [21, "month"],
      [-3, "quarter"],
      [0, "second"],
    ] as const) {
      attempt(() =>
        new Intl.RelativeTimeFormat(locale, { style, numeric: "auto" }).format(
          value,
          unit,
        ),
      );
    }
  for (const type of ["conjunction", "disjunction", "unit"] as const)
    for (const style of ["long", "short", "narrow"] as const)
      attempt(() =>
        new Intl.ListFormat(locale, { type, style }).format([
          "A",
          "B",
          "C",
          "D",
        ]),
      );
  const names: Array<[Intl.DisplayNamesOptions, string]> = [
    [{ type: "language" }, "en-US"],
    [{ type: "language" }, "de-AT"],
    [{ type: "language", languageDisplay: "standard" }, "de-AT"],
    [{ type: "language" }, "zh-Hant"],
    [{ type: "language", style: "short" }, "en-GB"],
    [{ type: "region" }, "US"],
    [{ type: "region", style: "short" }, "US"],
    [{ type: "script" }, "Cyrl"],
    [{ type: "currency" }, "JPY"],
    [{ type: "calendar" }, "buddhist"],
    [{ type: "dateTimeField" }, "weekOfYear"],
    [{ type: "dateTimeField", style: "narrow" }, "quarter"],
  ];
  for (const [options, code] of names)
    attempt(() => new Intl.DisplayNames(locale, options).of(code) ?? "");
  return out;
}

const PLURAL_LOCALES = [
  "en-US",
  "en-AU",
  "sw-KE",
  "zh-Hant-TW",
  "pt-PT",
  "pl-PL",
  "mt",
];

const COMPACT: Intl.PluralRulesOptions = Object.fromEntries([
  ["notation", "compact"],
]);

function plurals(locale: string): Array<string> {
  const rules = new Intl.PluralRules(locale) as Intl.PluralRules & {
    selectRange: (start: number, end: number) => string;
  };
  const ranges: Array<[number, number]> = [
    [1, 1],
    [0, 1],
    [1, 2],
    [2, 5],
  ];
  return [
    rules.resolvedOptions().locale,
    rules.resolvedOptions().pluralCategories.join(","),
    new Intl.PluralRules(locale, COMPACT).select(1_500_000),
    ...ranges.map(([start, end]) => rules.selectRange(start, end)),
  ];
}

async function withIntl(
  host: Tree | undefined,
  locales: Array<string>,
  run: () => void,
): Promise<void> {
  const saved = APIS.map(
    (name) => [name, Object.getOwnPropertyDescriptor(Intl, name)] as const,
  );
  const toLocaleString = Object.getOwnPropertyDescriptor(
    Number.prototype,
    "toLocaleString",
  );
  const directory = mkdtempSync(path.join(tmpdir(), "sn-intl-hosted-"));
  const file = path.join(directory, "intl.mjs");
  writeFileSync(file, await intlSource(locales));
  try {
    if (host != null) Reflect.set(globalThis, "__sveltenative", host);
    for (const name of APIS) Reflect.deleteProperty(Intl, name);
    await import(pathToFileURL(file).href);
    run();
  } finally {
    Reflect.deleteProperty(globalThis, "__sveltenative");
    Reflect.deleteProperty(Intl, Symbol.for("@formatjs/intlHostDefaultLocale"));
    for (const [name, descriptor] of saved)
      if (descriptor != null) Reflect.defineProperty(Intl, name, descriptor);
    if (toLocaleString != null)
      Reflect.defineProperty(
        Number.prototype,
        "toLocaleString",
        toLocaleString,
      );
    rmSync(directory, { recursive: true, force: true });
  }
}

it("formats numbers, relative times, lists, and names in any device locale from the host's facts and the gap tables", async () => {
  const icuPlurals = PLURAL_LOCALES.map((locale) => plurals(locale));
  const expected = new Map<string, Array<string>>();
  await withIntl(undefined, LOCALES, () => {
    for (const locale of LOCALES) expected.set(locale, probes(locale));
  });
  const { pack } = gapPack("ios");
  const headerSize = Buffer.from(pack).readUInt32LE(0);
  const index = JSON.parse(
    Buffer.from(pack.subarray(4, 4 + headerSize)).toString(),
  ) as Record<string, [number, number, number]>;
  const loads: Array<string> = [];
  const gap = (locale: string): string => {
    const entry = index[locale];
    if (entry == null) return "";
    loads.push(locale);
    const [offset, length] = entry;
    const start = 4 + headerSize + offset;
    return inflateRawSync(pack.subarray(start, start + length)).toString();
  };
  await withIntl(
    {
      languages: ["de-DE"],
      intlData: (kind: string, tag: string, request: string) =>
        kind === "gap" ? gap(tag) : foundationHost(kind, tag, request),
    },
    ["en"],
    () => {
      for (const locale of LOCALES)
        expect({ locale, probes: probes(locale) }).toEqual({
          locale,
          probes: expected.get(locale),
        });
      expect(new Intl.NumberFormat().resolvedOptions().locale).toBe("de-DE");
      expect(PLURAL_LOCALES.map((locale) => plurals(locale))).toEqual(
        icuPlurals,
      );
    },
  );
  expect(loads).toContain("de");
}, 120_000);
