import { expect, it } from "vitest";
import { duration, iosHost, LOCALES, withIntl } from "./intl-host.ts";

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

it("formats numbers, relative times, lists, and names in any device locale from the host's facts and the gap tables", async () => {
  const icuPlurals = PLURAL_LOCALES.map((locale) => plurals(locale));
  const icuDurations = LOCALES.map((locale) => duration(locale));
  const expected = new Map<string, Array<string>>();
  await withIntl(undefined, LOCALES, () => {
    for (const locale of LOCALES) expected.set(locale, probes(locale));
  });
  const loads: Array<string> = [];
  await withIntl(iosHost(loads), ["en"], () => {
    for (const locale of LOCALES)
      expect({ locale, probes: probes(locale) }).toEqual({
        locale,
        probes: expected.get(locale),
      });
    expect(new Intl.NumberFormat().resolvedOptions().locale).toBe("de-DE");
    expect(PLURAL_LOCALES.map((locale) => plurals(locale))).toEqual(icuPlurals);
    expect(LOCALES.map((locale) => duration(locale))).toEqual(icuDurations);
  });
  expect(loads).toContain("de");
}, 120_000);
