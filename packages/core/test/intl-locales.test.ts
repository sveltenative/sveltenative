import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import type { DateFacts } from "#intl-data";
import { formatPattern, intervalPattern, SAMPLE_ENDS } from "#intl-data";
import { intlSource } from "#vite-intl";

type Widths<T> = { narrow: T; short: T; long: T };

type RawDate = {
  am: string;
  pm: string;
  dayPeriods: Widths<Record<string, string>>;
  month: Widths<Array<string>>;
  monthStandalone?: Widths<Array<string>>;
  weekday: Widths<Array<string>>;
  era: Widths<{ BC: string; AD: string }>;
  dateFormat: Record<string, string>;
  timeFormat: Record<string, string>;
  dateTimeFormat: Record<string, string>;
  dateTimeFormatAtTime: Record<string, string>;
  intervalFormats: Record<string, unknown>;
  hourCycle: string;
  hourCycle12: string;
  hourCycle24: string;
  gmtFormat: string;
  hourFormat: string;
  nu: Array<string>;
  formats: { gregory: Record<string, string> };
  timeZoneName: Record<string, unknown>;
};

const require = createRequire(import.meta.url);

function rawDate(locale: string): RawDate {
  const directory = path.dirname(
    require.resolve("@formatjs/intl-datetimeformat/polyfill-force.js"),
  );
  const added: Array<{ data: RawDate }> = [];
  runInNewContext(
    readFileSync(path.join(directory, "locale-data", `${locale}.js`), "utf8"),
    {
      Intl: {
        DateTimeFormat: {
          __addLocaleData: (entry: { data: RawDate }) => {
            added.push(entry);
          },
        },
      },
      globalThis: {},
      JSON,
    },
  );
  const [entry] = added;
  if (entry == null) throw new Error(`no data for ${locale}`);
  return entry.data;
}

function widths<T>(value: Widths<T>): [T, T, T] {
  return [value.narrow, value.short, value.long];
}

function factsFrom(
  raw: RawDate,
  requested: { skeletons: Array<string> },
): DateFacts {
  const formats: Record<string, string> = {};
  for (const skeleton of requested.skeletons) {
    const pattern = raw.formats.gregory[skeleton];
    if (pattern != null) formats[skeleton] = pattern;
  }
  const intervals: Record<string, Record<string, string>> = {};
  for (const [key, value] of Object.entries(raw.intervalFormats))
    if (
      typeof value === "object" &&
      value != null &&
      /^[A-Za-z]+$/u.test(key)
    ) {
      const { date: _, ...fields } = value as Record<string, string>;
      intervals[key] = fields;
    }
  return {
    nu: raw.nu[0] ?? "latn",
    digits: [..."0123456789"],
    hourCycle: raw.hourCycle,
    hourCycle12: raw.hourCycle12,
    hourCycle24: raw.hourCycle24,
    am: raw.am,
    pm: raw.pm,
    periods: widths(raw.dayPeriods),
    months: widths(raw.month),
    standaloneMonths: widths(raw.monthStandalone ?? raw.month),
    weekdays: widths(raw.weekday),
    standaloneWeekdays: widths(raw.weekday),
    eras: widths(raw.era).map((era) => [era.BC, era.AD]) as DateFacts["eras"],
    dateStyles: raw.dateFormat as DateFacts["dateStyles"],
    timeStyles: raw.timeFormat as DateFacts["timeStyles"],
    glue: raw.dateTimeFormat as DateFacts["glue"],
    atTime: raw.dateTimeFormatAtTime as DateFacts["atTime"],
    formats,
    intervals,
    fallback: String(raw.intervalFormats.intervalFormatFallback),
    gmt: raw.gmtFormat,
    hourFormat: raw.hourFormat,
  };
}

const DATE = new Date(Date.UTC(2026, 11, 10, 9, 30, 5));

const OPTIONS: Array<Intl.DateTimeFormatOptions> = [
  { dateStyle: "full" },
  { dateStyle: "long", timeStyle: "short" },
  { dateStyle: "short" },
  { timeStyle: "medium" },
  { year: "numeric", month: "long", day: "numeric" },
  { month: "short", day: "numeric", weekday: "long" },
  { hour: "numeric", minute: "2-digit" },
  { hour: "numeric", minute: "2-digit", hour12: true },
  {},
];

const PROBES: Array<Intl.DateTimeFormatOptions> = [
  { dateStyle: "full" },
  { dateStyle: "long" },
  { dateStyle: "medium" },
  { dateStyle: "short" },
  { timeStyle: "full" },
  { timeStyle: "medium" },
  { timeStyle: "short" },
  { dateStyle: "long", timeStyle: "short" },
  { dateStyle: "full", timeStyle: "medium" },
  { dateStyle: "short", timeStyle: "short" },
  {},
  { year: "numeric", month: "long", day: "numeric" },
  { month: "short", day: "numeric" },
  { weekday: "long", month: "long", day: "numeric" },
  { year: "numeric", month: "2-digit", day: "2-digit" },
  { hour: "numeric", minute: "2-digit" },
  { hour: "numeric", minute: "2-digit", hour12: true },
  { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false },
  { month: "long" },
  { era: "long", year: "numeric" },
  { hour: "numeric", dayPeriod: "long" },
  {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  },
];

const PROBE_LOCALES = ["de", "ar", "ja", "hi"];

const SKEWED_FROM_NODE_CLDR = new Set(["ja 13", "hi 11"]);

function probe(locale: string): Array<string> {
  return PROBES.filter(
    (_, index) => !SKEWED_FROM_NODE_CLDR.has(`${locale} ${index}`),
  ).map((options) =>
    chromium(
      new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
        DATE,
      ),
    ),
  );
}

function chromium(text: string): string {
  return text.replaceAll(/[\u{2009}\u{202F}]/gu, " ");
}

function deficient(): unknown {
  const Native = Intl.DateTimeFormat;
  return Object.assign(
    (locales?: string, options?: object): object => {
      const instance = new Native(locales, options);
      return {
        format: (date: Date) => instance.format(date),
        resolvedOptions: () => instance.resolvedOptions(),
      };
    },
    {
      supportedLocalesOf: (locales: Array<string>) =>
        Native.supportedLocalesOf(locales),
    },
  );
}

async function withHost(
  languages: Array<string>,
  intlData: (kind: string, locale: string, request: string) => string,
  run: () => void,
): Promise<void> {
  const saved = Object.getOwnPropertyDescriptor(Intl, "DateTimeFormat");
  const toLocaleString = Object.getOwnPropertyDescriptor(
    Date.prototype,
    "toLocaleDateString",
  );
  const directory = mkdtempSync(path.join(tmpdir(), "sn-intl-locales-"));
  const file = path.join(directory, "intl.mjs");
  writeFileSync(file, await intlSource(["en"]));
  try {
    Reflect.set(globalThis, "__sveltenative", { languages, intlData });
    Object.defineProperty(Intl, "DateTimeFormat", {
      value: deficient(),
      writable: true,
      configurable: true,
    });
    await import(pathToFileURL(file).href);
    run();
  } finally {
    Reflect.deleteProperty(globalThis, "__sveltenative");
    Reflect.deleteProperty(Intl, Symbol.for("@formatjs/intlHostDefaultLocale"));
    if (saved != null) Reflect.defineProperty(Intl, "DateTimeFormat", saved);
    if (toLocaleString != null)
      Reflect.defineProperty(
        Date.prototype,
        "toLocaleDateString",
        toLocaleString,
      );
    rmSync(directory, { recursive: true, force: true });
  }
}

it("builds a device locale's date data from the host's facts, as Chromium formats it", async () => {
  const expected = OPTIONS.map((options) =>
    new Intl.DateTimeFormat("tr-TR", { ...options, timeZone: "UTC" }).format(
      DATE,
    ),
  );
  const expectedRange = new Intl.DateTimeFormat("tr-TR", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
    .formatRange(DATE, new Date(Date.UTC(2026, 11, 14)))
    .replaceAll(/[\u{2009}\u{202F}]/gu, " ");
  const probed = PROBE_LOCALES.map((locale) => probe(locale));
  const raws = new Map(
    ["tr", ...PROBE_LOCALES].map((locale) => [locale, rawDate(locale)]),
  );
  const calls: Array<string> = [];
  await withHost(
    ["tr-TR", "en-US"],
    (kind, locale, request) => {
      calls.push(`${kind} ${locale}`);
      const raw = raws.get(locale.split("-", 1)[0] ?? "");
      if (kind === "zone" && raw != null) {
        const { zone } = JSON.parse(request) as { zone: string };
        return JSON.stringify(raw.timeZoneName[zone] ?? null);
      }
      if (kind !== "DateTimeFormat" || raw == null) return "";
      return JSON.stringify(
        factsFrom(raw, JSON.parse(request) as { skeletons: Array<string> }),
      );
    },
    () => {
      expect(
        OPTIONS.map((options) =>
          new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" })
            .format(DATE)
            .replaceAll("\u{202F}", " "),
        ),
      ).toEqual(expected);
      expect(new Intl.DateTimeFormat().resolvedOptions().locale).toBe("tr-TR");
      expect(
        new Intl.DateTimeFormat("tr-TR", {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }).formatRange(DATE, new Date(Date.UTC(2026, 11, 14))),
      ).toBe(expectedRange);
      expect(DATE.toLocaleDateString("tr", { timeZone: "UTC" })).toBe(
        expected[2],
      );
      expect(
        new Intl.DateTimeFormat("en-US", { timeZone: "UTC" }).format(DATE),
      ).toBe("12/10/2026");
      expect(new Intl.DateTimeFormat("en-US").resolvedOptions().locale).toBe(
        "en-US",
      );
      expect(PROBE_LOCALES.map((locale) => probe(locale))).toEqual(probed);
      expect(
        calls.filter((call) => call === "DateTimeFormat tr-TR"),
      ).toHaveLength(1);
      expect(calls).toContain("DateTimeFormat en-US");
      expect(Intl.DateTimeFormat.supportedLocalesOf(["ja", "xx"])).toEqual([
        "ja",
      ]);
    },
  );
}, 60_000);

function buddhist(time: number): Array<number> {
  const date = new Date(time);
  return [
    0,
    date.getUTCFullYear() + 543,
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCDay(),
  ];
}

it("formats in a locale's default calendar with the host's calendar facts", async () => {
  const raw = rawDate("th");
  await withHost(
    ["th-TH"],
    (kind, _, request) => {
      const parsed = JSON.parse(request) as {
        calendar?: string;
        skeletons: Array<string>;
        start: number;
        ends: Record<string, number>;
        time: number;
      };
      if (kind === "calendarDate") return JSON.stringify(buddhist(parsed.time));
      if (kind !== "DateTimeFormat") return "";
      const facts = factsFrom(raw, parsed);
      if (parsed.calendar == null)
        return JSON.stringify({ ...facts, calendar: "buddhist" });
      const dates: Record<string, Array<number>> = {};
      for (const time of [parsed.start, ...Object.values(parsed.ends)])
        dates[String(time)] = buddhist(time);
      return JSON.stringify({
        ...facts,
        eras: [["พ.ศ."], ["พ.ศ."], ["พุทธศักราช"]],
        dates,
      });
    },
    () => {
      const long = { dateStyle: "long", timeZone: "UTC" } as const;
      expect(
        new Intl.DateTimeFormat("th", long).resolvedOptions().calendar,
      ).toBe("buddhist");
      expect(new Intl.DateTimeFormat("th", long).format(DATE)).toBe(
        "10 ธันวาคม พ.ศ. 2569",
      );
      expect(
        new Intl.DateTimeFormat("th-u-ca-gregory", long).format(DATE),
      ).toBe("10 ธันวาคม ค.ศ. 2026");
      expect(
        new Intl.DateTimeFormat("th", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).formatRange(DATE, new Date(Date.UTC(2027, 0, 14))),
      ).toBe("ธันวาคม 2569 – มกราคม 2570");
    },
  );
}, 60_000);

it("derives interval patterns from the formatted samples a platform gives back", () => {
  const raw = rawDate("tr");
  const facts = factsFrom(raw, { skeletons: Object.keys(raw.formats.gregory) });
  const pattern = facts.formats.MMMd ?? "";
  expect(formatPattern(facts, pattern, Date.UTC(2026, 2, 14))).toEqual([
    ["d", "14"],
    ["", " "],
    ["MMM", "Mar"],
  ]);
  expect(intervalPattern(facts, pattern, "14–27 Mar", SAMPLE_ENDS.d ?? 0)).toBe(
    "d–d MMM",
  );
  expect(
    intervalPattern(facts, pattern, "14 Mar – 27 May", SAMPLE_ENDS.M ?? 0),
  ).toBe("d MMM – d MMM");
  expect(
    intervalPattern(
      facts,
      "d MMMM y",
      "14 Mart – 27 Mayıs 2026",
      SAMPLE_ENDS.M ?? 0,
    ),
  ).toBe("d MMMM – d MMMM y");
});
