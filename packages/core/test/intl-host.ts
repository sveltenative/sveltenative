import { Buffer } from "node:buffer";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { inflateRawSync } from "node:zlib";
import { intlSource } from "#vite-intl";
import { gapPack } from "#vite-intl-gaps";

export type Tree = Record<string, unknown>;

const require = createRequire(import.meta.url);

export const APIS = [
  "NumberFormat",
  "RelativeTimeFormat",
  "ListFormat",
  "DisplayNames",
  "PluralRules",
  "DurationFormat",
] as const;

const FOUNDATION_UNITS = new Set([
  "kilometer",
  "kilometer-per-hour",
  "hour",
  "minute",
  "byte",
  "celsius",
]);

export const LOCALES = ["de-DE", "ru-RU", "ar-EG", "ja-JP", "en-GB", "fr-CA"];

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

export function tree(value: unknown): Tree {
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

export function iosHost(loads: Array<string> = []): Tree {
  const { pack } = gapPack("ios");
  const headerSize = Buffer.from(pack).readUInt32LE(0);
  const index = JSON.parse(
    Buffer.from(pack.subarray(4, 4 + headerSize)).toString(),
  ) as Record<string, [number, number, number]>;
  const gap = (locale: string): string => {
    const entry = index[locale];
    if (entry == null) return "";
    loads.push(locale);
    const [offset, length] = entry;
    const start = 4 + headerSize + offset;
    return inflateRawSync(pack.subarray(start, start + length)).toString();
  };
  return {
    languages: ["de-DE"],
    intlData: (kind: string, tag: string, request: string) =>
      kind === "gap" ? gap(tag) : foundationHost(kind, tag, request),
  };
}

export function duration(locale: string): string {
  const DurationFormat = Reflect.get(Intl, "DurationFormat") as new (
    locale: string,
    options: { style: string },
  ) => { format: (duration: Record<string, number>) => string };
  return new DurationFormat(locale, { style: "long" }).format({
    hours: 2,
    minutes: 5,
  });
}
export async function withIntl(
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
