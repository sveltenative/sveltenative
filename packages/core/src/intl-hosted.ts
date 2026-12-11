import type { Tables } from "./intl-data.ts";
import { pluralData } from "./intl-data.ts";

export type Call = (kind: string, locale: string, request: string) => string;

type Tree = Record<string, unknown>;

export type HostedContext = {
  call: Call;
  tables: Tables;
  tag: string;
  gap: () => Tree;
};

const WIDTHS = ["long", "short", "narrow"] as const;

const RELATIVE_UNITS = [
  "second",
  "minute",
  "hour",
  "day",
  "week",
  "month",
  "quarter",
  "year",
];

const DECIMAL_SAMPLES = [1.5, 0.5, 2.5, 0.1, 1.1, 2.1, 1.25, 0.25];

const INTEGER_SAMPLES = Array.from(
  { length: 1001 },
  (_, index) => (index + 1) % 1001,
);

function tree(value: unknown): Tree {
  return typeof value === "object" && value != null ? (value as Tree) : {};
}

function at(value: unknown, ...keys: Array<string>): unknown {
  let current = value;
  for (const key of keys) {
    if (typeof current !== "object" || current == null) return undefined;
    current = (current as Tree)[key];
  }
  return current;
}

function lazy(target: Tree, key: string, get: () => unknown): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get: () => {
      const value = get();
      Object.defineProperty(target, key, {
        value,
        configurable: true,
        enumerable: true,
        writable: true,
      });
      return value;
    },
  });
}

function deferred(load: () => unknown): Tree {
  let target: Tree | undefined;
  const resolved = (): Tree => {
    target ??= { ...tree(load()) };
    return target;
  };
  return new Proxy<Tree>(
    {},
    {
      get: (_, key) => Reflect.get(resolved(), key) as unknown,
      has: (_, key) => Reflect.has(resolved(), key),
      ownKeys: () => Reflect.ownKeys(resolved()),
      getOwnPropertyDescriptor: (_, key) => {
        const descriptor = Reflect.getOwnPropertyDescriptor(resolved(), key);
        return descriptor == null
          ? undefined
          : { ...descriptor, configurable: true };
      },
    },
  );
}

function dictionary(resolve: (key: string) => unknown, known: Tree = {}): Tree {
  const values: Tree = { ...known };
  const misses = new Set<string>();
  const isKnown = (key: string | symbol): boolean => {
    if (typeof key !== "string") return false;
    if (Object.hasOwn(values, key)) return true;
    if (misses.has(key)) return false;
    const value = resolve(key);
    if (value === undefined) {
      misses.add(key);
      return false;
    }
    values[key] = value;
    return true;
  };
  return new Proxy<Tree>(
    {},
    {
      get: (_, key) => (isKnown(key) ? values[key as string] : undefined),
      has: (_, key) => isKnown(key),
      ownKeys: () => Reflect.ownKeys(values),
      getOwnPropertyDescriptor: (_, key) =>
        isKnown(key)
          ? {
              value: values[key as string],
              writable: true,
              enumerable: true,
              configurable: true,
            }
          : undefined,
    },
  );
}

function truncations(tag: string): Array<string> {
  const out: Array<string> = [];
  for (let cut = tag.length; cut > 0; cut = tag.lastIndexOf("-", cut - 1))
    out.push(tag.slice(0, cut));
  return out;
}

function maximized(tag: string): string {
  try {
    return new Intl.Locale(tag).maximize().toString();
  } catch {
    return tag;
  }
}

function merged(base: Tree, changes: Tree): Tree {
  const out = { ...base };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) Reflect.deleteProperty(out, key);
    else if (typeof value === "object" && !Array.isArray(value))
      out[key] = merged(tree(base[key]), value as Tree);
    else out[key] = value;
  }
  return out;
}

export function gapLoader(
  index: Array<string>,
  read: (locale: string) => unknown,
): (tag: string) => Tree {
  const known = new Set(index);
  const entries = new Map<string, Tree>();
  const results = new Map<string, Tree>();
  const entry = (locale: string): Tree => {
    let found = entries.get(locale);
    if (found == null) {
      found = tree(read(locale));
      entries.set(locale, found);
    }
    return found;
  };
  return (tag) => {
    let result = results.get(tag);
    if (result != null) return result;
    const first = [
      tag,
      ...truncations(maximized(tag)),
      ...truncations(tag),
    ].find((candidate) => known.has(candidate));
    result = {};
    if (first != null)
      for (const locale of truncations(first).toReversed())
        if (known.has(locale)) result = merged(result, entry(locale));
    results.set(tag, result);
    return result;
  };
}

function facts(context: HostedContext, kind: string, request: Tree): unknown {
  const text = context.call(kind, context.tag, JSON.stringify(request));
  return text === "" ? undefined : (JSON.parse(text) as unknown);
}

type Plurals = {
  categories: { cardinal: Array<string> };
  fn: (value: number | string) => string;
};

function plurals(context: HostedContext): Plurals | undefined {
  return (pluralData(context.tables, context.tag) ?? undefined) as
    | Plurals
    | undefined;
}

function firstPerCategory(
  rules: Plurals | undefined,
  values: Iterable<number>,
): Tree {
  const samples: Tree = {};
  for (const value of values) {
    const category = rules?.fn(value) ?? "other";
    if (!Object.hasOwn(samples, category)) samples[category] = value;
  }
  return samples;
}

function* range(start: number, end: number): Generator<number> {
  for (let value = start; value < end; value++) yield value;
}

export function pluralSamples(rules: Plurals | undefined): Tree {
  if (rules == null) return { other: 2 };
  return firstPerCategory(rules, [...INTEGER_SAMPLES, ...DECIMAL_SAMPLES]);
}

const COMPACT_DECIMALS = DECIMAL_SAMPLES.filter((sample) => sample >= 1);

function compactSamples(rules: Plurals | undefined): Array<Tree> {
  const out: Array<Tree> = [];
  for (let digits = 1; digits <= 4; digits++) {
    const integers = range(10 ** (digits - 1), 10 ** digits);
    out.push(
      firstPerCategory(
        rules,
        digits === 1 && rules != null
          ? [...integers, ...COMPACT_DECIMALS]
          : integers,
      ),
    );
  }
  return out;
}

function listData(context: HostedContext): unknown {
  const host = facts(context, "ListFormat", {});
  if (host === undefined) return undefined;
  const data: Tree = {};
  for (const type of ["conjunction", "disjunction", "unit"]) {
    const entry: Tree = {};
    for (const width of WIDTHS) {
      const value = at(host, type, width);
      if (value == null)
        lazy(
          entry,
          width,
          () =>
            at(context.gap(), "list", type, width) ??
            at(host, "conjunction", "long"),
        );
      else entry[width] = value;
    }
    data[type] = entry;
  }
  return data;
}

function withCategories(
  patterns: Tree,
  gap: () => unknown,
  categories: Array<string>,
): Tree {
  for (const direction of ["future", "past"]) {
    const forms = tree(patterns[direction]);
    patterns[direction] = forms;
    for (const category of categories)
      if (!Object.hasOwn(forms, category))
        lazy(forms, category, () => at(gap(), direction, category));
  }
  return patterns;
}

function relativeData(context: HostedContext): unknown {
  const rules = plurals(context);
  const host = facts(context, "RelativeTimeFormat", {
    samples: pluralSamples(rules),
  });
  if (host === undefined) return undefined;
  const nu = String(at(host, "nu") ?? "latn");
  const data: Tree = {
    nu: [nu, ...context.tables.numberingSystems.filter((name) => name !== nu)],
  };
  const categories = rules?.categories.cardinal ?? ["other"];
  for (const unit of RELATIVE_UNITS)
    for (const key of [unit, `${unit}-short`, `${unit}-narrow`]) {
      const gap = (): unknown => at(context.gap(), "relative", key);
      const entry = at(host, key);
      if (entry == null) lazy(data, key, gap);
      else data[key] = withCategories(tree(entry), gap, categories);
    }
  return data;
}

function numberData(context: HostedContext): unknown {
  const rules = plurals(context);
  const samples = pluralSamples(rules);
  const compact = compactSamples(rules);
  const base = facts(context, "NumberFormat", { samples, compact });
  if (base === undefined) return undefined;
  const gapNumbers = (): Tree => tree(at(context.gap(), "number"));
  const nu = String(at(base, "nu"));
  const systems = dictionary(
    (name) => facts(context, "NumberFormat", { nu: name, samples, compact }),
    { [nu]: base },
  );
  const system = (name: string): Tree | undefined =>
    Object.hasOwn(systems, name) ? tree(systems[name]) : undefined;
  const symbols = dictionary((name) => {
    const found = system(name);
    if (found == null) return;
    const out = { ...tree(found.symbols) };
    for (const symbol of [
      "approximatelySign",
      "rangeSign",
      "superscriptingExponent",
    ])
      if (!Object.hasOwn(out, symbol))
        lazy(out, symbol, () => at(gapNumbers(), "symbols", symbol));
    return out;
  });
  const decimal = dictionary((name) => {
    const found = system(name);
    if (found == null) return;
    return {
      standard: found.decimal,
      short: found.short,
      long:
        found.long ?? deferred(() => at(gapNumbers(), "long") ?? found.short),
    };
  });
  const percent = dictionary((name) => system(name)?.percent);
  const currency = dictionary((name) => {
    const found = system(name);
    if (found == null) return;
    const out: Tree = {
      standard: found.currency,
      accounting: found.accounting,
      unitPattern: found.unitPattern ?? "{0} {1}",
    };
    if (found.currencySpacing == null)
      lazy(out, "currencySpacing", () => at(gapNumbers(), "currencySpacing"));
    else out.currencySpacing = found.currencySpacing;
    return out;
  });
  for (const table of [symbols, decimal, percent, currency])
    Reflect.has(table, nu);
  const currencies = dictionary((code) => {
    if (!/^[A-Z]{3}$/u.test(code)) return;
    const found = facts(context, "currency", { code, samples });
    if (found === undefined) return;
    const out = { ...tree(found) };
    if (!Object.hasOwn(out, "narrow"))
      lazy(
        out,
        "narrow",
        () => at(gapNumbers(), "narrow", code) ?? out.symbol ?? code,
      );
    return out;
  });
  const simple = dictionary((unit) => {
    const found = facts(context, "unit", { unit, samples });
    if (found === undefined) return at(gapNumbers(), "units", unit);
    const out = { ...tree(found) };
    if (!Object.hasOwn(out, "perUnit"))
      lazy(out, "perUnit", () => at(gapNumbers(), "perUnit", unit) ?? {});
    return out;
  });
  const compound: Tree = {};
  lazy(compound, "per", () => at(gapNumbers(), "per"));
  return {
    nu: [nu, ...context.tables.numberingSystems.filter((name) => name !== nu)],
    numbers: {
      nu: [nu],
      symbols,
      decimal,
      percent,
      currency,
      minimumGroupingDigits:
        at(base, "minimumGroupingDigits") ??
        at(gapNumbers(), "minimumGroupingDigits") ??
        1,
    },
    currencies,
    units: { simple, compound },
  };
}

const REGIONAL = /^[a-z]{2,3}-([A-Z]{2}|\d{3})$/u;

const SHORT_AS_NARROW = new Set(["language", "region", "script"]);

function nameData(context: HostedContext): unknown {
  if (facts(context, "DisplayNames", {}) === undefined) return undefined;
  const names = (): Tree => tree(at(context.gap(), "names"));
  const types: Tree = {};
  const table = (type: string, style: string, display?: string): Tree =>
    dictionary((code) => {
      const isRegional = display === "dialect" && REGIONAL.test(code);
      if (isRegional) {
        const dialect = at(names(), "dialect", style, code);
        if (dialect != null) return dialect;
      }
      const request: Tree = { type, style, code };
      if (display != null) request.display = display;
      const text = context.call(
        "DisplayNames",
        context.tag,
        JSON.stringify(request),
      );
      if (text !== "") return (JSON.parse(text) as unknown) ?? undefined;
      const found = at(
        names(),
        type === "language" ? (display ?? "standard") : type,
        style,
        code,
      );
      if (found != null || type !== "language" || style === "long")
        return found;
      const region = REGIONAL.exec(code)?.[1] ?? "";
      const short = at(names(), "region", "short", region);
      const long = tree(at(types, "language", display ?? "standard", "long"))[
        code
      ];
      const regionLong = tree(at(types, "region", "long"))[region];
      if (
        typeof short !== "string" ||
        typeof long !== "string" ||
        typeof regionLong !== "string" ||
        !long.includes(regionLong)
      )
        return;
      return long.replace(regionLong, () => short);
    });
  const styles = (type: string, display?: string): Tree => {
    const out: Tree = {};
    for (const style of WIDTHS)
      out[style] =
        style === "narrow" && SHORT_AS_NARROW.has(type)
          ? out.short
          : table(type, style, display);
    return out;
  };
  for (const type of [
    "region",
    "script",
    "currency",
    "calendar",
    "dateTimeField",
    "variant",
  ]) {
    types[type] = styles(type);
  }
  const language: Tree = {};
  for (const display of ["dialect", "standard"])
    language[display] = styles("language", display);
  types.language = language;
  return { types, patterns: deferred(() => at(names(), "patterns")) };
}

export function assembleHosted(name: string, context: HostedContext): unknown {
  if (name === "ListFormat") return listData(context);
  if (name === "RelativeTimeFormat") return relativeData(context);
  if (name === "NumberFormat") return numberData(context);
  if (name === "DisplayNames") return nameData(context);
  return undefined;
}
