export type LocaleEntry = { data: unknown; locale: string };

type DayPeriodRule = {
  name: string;
  from?: number;
  before?: number;
  at?: number;
};

type Lookup<T> = { entries: Array<T>; locales: Record<string, number> };

export type Tables = {
  regional: Array<string>;
  plurals: () => Lookup<unknown>;
  dayPeriods: () => Lookup<Array<DayPeriodRule>>;
};

type Widths<T> = [narrow: T, short: T, long: T];

type Styles = Record<"full" | "long" | "medium" | "short", string>;

type Ranges = Record<string, string>;

type CalendarDate = [
  era: number,
  year: number,
  month: number,
  day: number,
  weekday: number,
  leap?: number,
  ordinal?: number,
  related?: number,
];

type LeapMonth = {
  month: number;
  format: Widths<string>;
  standalone: Widths<string>;
  numeric: string;
};

export type DateFacts = {
  nu: string;
  digits: Array<string>;
  hourCycle: string;
  hourCycle12: string;
  hourCycle24: string;
  am: string;
  pm: string;
  periods: Widths<Record<string, string>>;
  months: Widths<Array<string>>;
  standaloneMonths: Widths<Array<string>>;
  weekdays: Widths<Array<string>>;
  standaloneWeekdays: Widths<Array<string>>;
  eras: Widths<Array<string>>;
  calendar?: string;
  dates?: Record<string, CalendarDate>;
  yearNames?: Array<string>;
  days?: Record<string, Array<string>>;
  leap?: LeapMonth;
  dateStyles: Styles;
  timeStyles: Styles;
  glue: Styles;
  atTime: Styles;
  formats: Record<string, string>;
  intervals?: Record<string, Ranges>;
  intervalSamples?: Record<string, Ranges>;
  fallback: string;
  gmt: string;
  hourFormat: string;
};

type Context = {
  tables: Tables;
  tag: string;
  zone: (zone: string) => unknown;
  calendar: (type: string) => unknown;
  days: (table: DayTable) => number;
};

export const SYNTHESIZED = new Set([
  "DateTimeFormat",
  "NumberFormat",
  "PluralRules",
  "RelativeTimeFormat",
  "ListFormat",
  "DisplayNames",
]);

const STYLES = ["full", "long", "medium", "short"] as const;

export const SAMPLE_START = Date.UTC(2026, 2, 14, 8, 25, 47);

export const SAMPLE_ENDS: Record<string, number> = {
  y: Date.UTC(2031, 4, 27, 16, 46, 47),
  M: Date.UTC(2026, 4, 27, 16, 46, 47),
  d: Date.UTC(2026, 2, 27, 16, 46, 47),
  a: Date.UTC(2026, 2, 14, 16, 46, 47),
  B: Date.UTC(2026, 2, 14, 16, 46, 47),
  h: Date.UTC(2026, 2, 14, 11, 46, 47),
  H: Date.UTC(2026, 2, 14, 11, 46, 47),
  m: Date.UTC(2026, 2, 14, 8, 46, 47),
};

function chain(tag: string): Array<string> {
  const tags: Array<string> = [];
  for (const start of [tag, maximize(tag)]) {
    let candidate = start;
    while (candidate !== "") {
      if (!tags.includes(candidate)) tags.push(candidate);
      candidate = candidate.slice(0, Math.max(0, candidate.lastIndexOf("-")));
    }
  }
  return tags;
}

function maximize(tag: string): string {
  try {
    return new Intl.Locale(tag).maximize().toString();
  } catch {
    return tag;
  }
}

function lookup<T>(table: Lookup<T>, tag: string): T | undefined {
  for (const candidate of chain(tag)) {
    const index = table.locales[candidate];
    if (index != null) return table.entries[index];
  }
  return undefined;
}

export function pluralData(tables: Tables, tag: string): unknown {
  return lookup(tables.plurals(), tag) ?? null;
}

function dayPeriodRules(tables: Tables, tag: string): Array<DayPeriodRule> {
  return lookup(tables.dayPeriods(), tag) ?? [];
}

const SKELETONS =
  "Bh Bhm Bhms E EBh EBhm EBhms EEEEd EHm EHms Ed Eh Ehm Ehms Gy GyM GyMEd GyMMM GyMMMEEEEd GyMMMEd GyMMMM GyMMMMEd GyMMMMd GyMMMd GyMd H HHmm HHmmO HHmmOOOO HHmmss HHmmssO HHmmssOOOO HHmmssv HHmmssvvvv HHmmssz HHmmsszzzz HHmmv HHmmvvvv HHmmz HHmmzzzz Hm HmmO HmmOOOO HmmssO HmmssOOOO Hmmssv Hmmssvvvv Hmmssz Hmmsszzzz Hmmv Hmmvvvv Hmmz Hmmzzzz Hms Hmsv Hmsvvvv Hmv Hmvvvv Hv M MEEEEd MEd MMM MMMEEEEd MMMEd MMMM MMMMEEEEd MMMMEd MMMMd MMMMdd MMMd MMMdd MMd MMdd Md Mdd S SS SSS d h hm hmmO hmmOOOO hmmssO hmmssOOOO hmmssv hmmssvvvv hmmssz hmmsszzzz hmmv hmmvvvv hmmz hmmzzzz hms hmsv hmsvvvv hmv hmvvvv hv m mmss ms s y yM yMEEEEd yMEd yMM yMMM yMMMEEEEd yMMMEd yMMMM yMMMMEEEEd yMMMMEd yMMMMd yMMMd yMMdd yMd yy yyMMM yyMMMd".split(
    " ",
  );

const INTERVAL_SKELETONS =
  "Bh Bhm Bhms Gy GyM GyMEd GyMMM GyMMMEEEEd GyMMMEd GyMMMM GyMMMMEd GyMMMMd GyMMMd GyMd H HHmm HHmmO HHmmOOOO HHmmss HHmmssO HHmmssOOOO HHmmssv HHmmssvvvv HHmmssz HHmmsszzzz HHmmv HHmmvvvv HHmmz HHmmzzzz Hm Hmm HmmO HmmOOOO Hmmss HmmssO HmmssOOOO Hmmssv Hmmssvvvv Hmmssz Hmmsszzzz Hmmv Hmmvvvv Hmmz Hmmzzzz Hms Hmsv Hmsvvvv Hmv Hmvvvv Hv Hvvvv Kmm Kmmss Kmmssz Kmmsszzzz M MEd MMM MMMEEEEd MMMEd MMMM MMMMEd MMMMd MMMd Md S SS SSS d h hm hmm hmmO hmmOOOO hmmss hmmssO hmmssOOOO hmmssv hmmssvvvv hmmssz hmmsszzzz hmmv hmmvvvv hmmz hmmzzzz hms hmsv hmsvvvv hmv hmvvvv hv hvvvv m mmss ms s y yM yMEd yMMM yMMMEEEEd yMMMEd yMMMM yMMMMEEEEd yMMMMEd yMMMMd yMMMd yMd".split(
    " ",
  );

const PATTERN_FIELD = /'(?:[^']|'')*'|([A-Za-z])\1*|[^A-Za-z']+/gu;

function skeletonOf(pattern: string): string {
  let skeleton = "";
  for (const match of pattern.matchAll(PATTERN_FIELD))
    if (match[1] != null) skeleton += match[0];
  return skeleton;
}

export function spaced(pattern: string): string {
  return pattern.replaceAll(/[\u{202F}\u{2009}]/gu, " ");
}

function matchHourLength(skeleton: string, pattern: string): string {
  const hour = /[hHkKj]+/u.exec(skeleton)?.[0].length;
  if (
    hour == null ||
    (hour === 1 && (!skeleton.includes("m") || /[sBb]/u.test(skeleton)))
  )
    return pattern;
  return pattern.replaceAll(
    PATTERN_FIELD,
    (token, letter: string | undefined) =>
      letter != null && "hHkK".includes(letter) ? letter.repeat(hour) : token,
  );
}

function intervalFields(skeleton: string): Array<string> {
  const letters = new Set(skeleton);
  const fields: Array<string> = [];
  if (letters.has("G") || letters.has("y")) fields.push("y");
  if (letters.has("M") || letters.has("L")) fields.push("M");
  if (letters.has("d")) fields.push("d");
  const isTwelve = letters.has("h") || letters.has("K");
  if (letters.has("B")) fields.push("B");
  else if (isTwelve) fields.push("a");
  if (isTwelve) fields.push("h");
  if (letters.has("H") || letters.has("k")) fields.push("H");
  if (letters.has("m")) fields.push("m");
  return fields;
}

function combined(facts: DateFacts): Record<string, string> {
  const entries: Array<[key: string, pattern: string]> = [
    ...SKELETONS.flatMap((skeleton): Array<[string, string]> => {
      const pattern = facts.formats[skeleton];
      return pattern == null
        ? []
        : [[skeleton, matchHourLength(skeleton, pattern)]];
    }),
    ...STYLES.map((style): [string, string] => [
      facts.dateStyles[style],
      facts.dateStyles[style],
    ]),
    ...STYLES.map((style): [string, string] => [
      facts.timeStyles[style],
      facts.timeStyles[style],
    ]),
  ];
  const formats: Record<string, string> = Object.fromEntries(entries);
  const dates: typeof entries = [];
  const times: typeof entries = [];
  for (const entry of entries) {
    const fields = skeletonOf(entry[0]);
    const hasDate = /[GyYuMLdEcDQqUW]/u.test(fields);
    const hasTime = /[hHkKjmsaBbzvVOX]/u.test(fields);
    if (hasDate && !hasTime) dates.push(entry);
    else if (
      hasTime &&
      !hasDate &&
      (/[hHkK]/u.test(fields) || new Set(fields).size > 1)
    )
      times.push(entry);
  }
  for (const [dateKey, datePattern] of dates) {
    const width = widthOfDate(skeletonOf(dateKey));
    const glue = facts.glue[width];
    const atTime = facts.atTime[width];
    for (const [timeKey, timePattern] of times)
      formats[fill(glue, timeKey, dateKey)] = fill(
        atTime,
        timePattern,
        datePattern,
      );
  }
  return formats;
}

export function factsRequest(
  name: string,
  tables: Tables,
  tag: string,
  calendar = "gregorian",
): unknown {
  if (name !== "DateTimeFormat") return {};
  const intervals: Record<string, Array<string>> = {};
  for (const skeleton of INTERVAL_SKELETONS)
    intervals[skeleton] = intervalFields(skeleton);
  const periods = [
    { name: "midnight", at: 0 },
    { name: "am", at: 9 * 3_600_000 },
    { name: "noon", at: 12 * 3_600_000 },
    { name: "pm", at: 15 * 3_600_000 },
  ];
  for (const rule of dayPeriodRules(tables, tag))
    if (rule.from != null)
      periods.push({ name: rule.name, at: rule.from + 60_000 });
  return {
    ...(calendar !== "gregorian" && { calendar }),
    skeletons: SKELETONS,
    intervals,
    periods,
    start: SAMPLE_START,
    ends: SAMPLE_ENDS,
  };
}

function digitsOf(text: string, digits: Array<string>): string {
  let out = "";
  for (const char of text)
    out += /\d/u.test(char) ? (digits[Number(char)] ?? char) : char;
  return out;
}

function padded(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

type Moment = {
  era: number;
  relatedYear: number;
  ordinal: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

function widthOf(count: number): 0 | 1 | 2 {
  if (count >= 5) return 0;
  return count === 4 ? 2 : 1;
}

function numeric(facts: DateFacts, value: number, count: number): string {
  return digitsOf(padded(value, Math.min(count, 2)), facts.digits);
}

function weekdayName(facts: DateFacts, count: number, weekday: number): string {
  return facts.weekdays[widthOf(Math.max(count, 3))][weekday] ?? "";
}

function weekdayField(facts: DateFacts, count: number, moment: Moment): string {
  return count <= 2
    ? numeric(facts, moment.weekday + 1, count)
    : weekdayName(facts, count, moment.weekday);
}

const FIELDS: Record<
  string,
  (facts: DateFacts, count: number, moment: Moment) => string
> = {
  y: (facts, count, { year }) =>
    digitsOf(count === 2 ? padded(year % 100, 2) : String(year), facts.digits),
  M: (facts, count, { month, ordinal }) =>
    count <= 2
      ? numeric(facts, ordinal + 1, count)
      : (facts.months[widthOf(count)][month] ?? ""),
  L: (facts, count, { month, ordinal }) =>
    count <= 2
      ? numeric(facts, ordinal + 1, count)
      : (facts.standaloneMonths[widthOf(count)][month] ?? ""),
  d: (facts, count, { day }) => numeric(facts, day, count),
  E: (facts, count, { weekday }) => weekdayName(facts, count, weekday),
  c: weekdayField,
  e: weekdayField,
  G: (facts, count, { era }) => facts.eras[widthOf(count)][era] ?? "",
  r: (facts, _, { relatedYear }) => digitsOf(String(relatedYear), facts.digits),
  U: (facts, _, { year }) =>
    facts.yearNames?.[year - 1] ?? digitsOf(String(year), facts.digits),
  a: (facts, count, { hour }) => {
    const half = hour < 12 ? "am" : "pm";
    if (count >= 4) return facts.periods[widthOf(count)][half] ?? "";
    return facts[half];
  },
  h: (facts, count, { hour }) =>
    numeric(facts, hour % 12 === 0 ? 12 : hour % 12, count),
  K: (facts, count, { hour }) => numeric(facts, hour % 12, count),
  H: (facts, count, { hour }) => numeric(facts, hour, count),
  k: (facts, count, { hour }) => numeric(facts, hour === 0 ? 24 : hour, count),
  m: (facts, count, { minute }) => numeric(facts, minute, count),
  s: (facts, count, { second }) => numeric(facts, second, count),
};

function literalOf(token: string): string {
  if (!token.startsWith("'")) return token;
  return token.slice(1, -1).replaceAll("''", "'") || "'";
}

export function formatPattern(
  facts: DateFacts,
  pattern: string,
  time: number,
): Array<[token: string, value: string]> {
  const date = new Date(time);
  const year = date.getUTCFullYear();
  const [
    era,
    calendarYear,
    month,
    day,
    weekday,
    ,
    ordinal = month,
    related = calendarYear,
  ] = facts.dates?.[String(time)] ?? [
    year > 0 ? 1 : 0,
    year,
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCDay(),
  ];
  const moment: Moment = {
    era,
    relatedYear: related,
    ordinal,
    year: calendarYear,
    month,
    day,
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    weekday,
  };
  const pieces: Array<[string, string]> = [];
  for (const [token, letter] of pattern.matchAll(PATTERN_FIELD)) {
    if (letter == null) pieces.push(["", literalOf(token)]);
    else
      pieces.push([
        token,
        FIELDS[letter]?.(facts, token.length, moment) ?? token,
      ]);
  }
  return pieces;
}

function quoted(literal: string): string {
  if (literal === "") return "";
  return /[A-Za-z']/u.test(literal)
    ? `'${literal.replaceAll("'", "''")}'`
    : literal;
}

function intervalCandidates(
  facts: DateFacts,
  pattern: string,
  end: number,
): Array<[token: string, value: string]> {
  const tokens = new Set<string>();
  for (const [token, letter] of pattern.matchAll(PATTERN_FIELD)) {
    if (letter == null) continue;
    tokens.add(token);
    if (token.length === 1 && "dMLHhKkms".includes(letter))
      tokens.add(token + token);
    if (token.length >= 3 && "ML".includes(letter))
      tokens.add(letter + letter).add(letter);
  }
  const candidates: Array<[token: string, value: string]> = [];
  for (const time of [SAMPLE_START, end])
    for (const token of tokens) {
      const value = spaced(formatPattern(facts, token, time)[0]?.[1] ?? "");
      if (value !== "") candidates.push([token, value]);
    }
  return candidates.toSorted((left, right) => right[1].length - left[1].length);
}

export function intervalPattern(
  facts: DateFacts,
  pattern: string,
  sample: string,
  end: number,
): string | null {
  const candidates = intervalCandidates(facts, pattern, end);
  let out = "";
  let literal = "";
  let at = 0;
  let matched = 0;
  while (at < sample.length) {
    const found = candidates.find(([, value]) => sample.startsWith(value, at));
    if (found == null) {
      literal += sample[at];
      at += 1;
      continue;
    }
    out += quoted(literal) + found[0];
    literal = "";
    at += found[1].length;
    matched += 1;
  }
  out += quoted(literal);
  return matched === 0 ? null : out;
}

function widthOfDate(skeleton: string): keyof Styles {
  if (skeleton.includes("MMMM") || skeleton.includes("LLLL"))
    return /[Ec]/u.test(skeleton) ? "full" : "long";
  return skeleton.includes("MMM") ? "medium" : "short";
}

function fill(connector: string, time: string, date: string): string {
  return connector.replace("{0}", () => time).replace("{1}", () => date);
}

function sampledRanges(facts: DateFacts): Record<string, Ranges> {
  const ranges: Record<string, Ranges> = { ...facts.intervals };
  const sampled = Object.entries(facts.intervalSamples ?? {});
  for (const [skeleton, samples] of sampled) {
    const pattern = facts.formats[skeleton];
    if (pattern == null) continue;
    const found: Ranges = {};
    for (const [field, sample] of Object.entries(samples)) {
      const end = SAMPLE_ENDS[field];
      const derived =
        end == null ? null : intervalPattern(facts, pattern, sample, end);
      if (derived != null) found[field] = derived;
    }
    ranges[skeleton] = found;
  }
  return ranges;
}

function dateIntervals(facts: DateFacts): Record<string, unknown> {
  const intervals: Record<string, unknown> = {
    intervalFormatFallback: facts.fallback,
  };
  const ranges = sampledRanges(facts);
  const shortDate = facts.formats.yMd ?? facts.dateStyles.short;
  for (const [skeleton, fields] of Object.entries(ranges)) {
    if (Object.keys(fields).length === 0) continue;
    const pattern = facts.formats[skeleton] ?? skeleton;
    const isTime = !/[GyMLdEc]/u.test(skeleton);
    intervals[skeleton] = isTime
      ? {
          ...fields,
          date: fill(
            facts.fallback,
            fill(facts.glue.short, pattern, shortDate),
            fill(facts.glue.short, pattern, shortDate),
          ),
        }
      : fields;
  }
  for (const style of STYLES) {
    const pattern = facts.timeStyles[style];
    const fields = ranges[skeletonOf(pattern)];
    if (fields != null && intervals[pattern] == null)
      intervals[pattern] = fields;
  }
  return intervals;
}

function intervalTemplates(facts: DateFacts): unknown {
  const dates: Array<[string, string, string, string]> = [];
  for (const [skeleton, pattern] of Object.entries(facts.formats)) {
    if (/[^GyMLdEc]/u.test(skeleton)) continue;
    const width = widthOfDate(skeleton);
    dates.push([skeleton, pattern, facts.glue[width], facts.atTime[width]]);
  }
  const times: Array<[string, string, Ranges]> = [];
  const add = (key: string, pattern: string): void => {
    const fields =
      facts.intervals?.[skeletonOf(pattern)] ?? facts.intervals?.[key] ?? {};
    times.push([
      key,
      pattern,
      { ...fields, fallback: fill(facts.fallback, pattern, pattern) },
    ]);
  };
  for (const style of STYLES)
    add(facts.timeStyles[style], facts.timeStyles[style]);
  return { dates, times };
}

function timeZoneNames(context: Context): object {
  const cache = new Map<string, unknown>();
  const named = (zone: string): unknown => {
    if (!cache.has(zone)) cache.set(zone, context.zone(zone));
    return cache.get(zone);
  };
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === "string" ? named(key) : undefined),
      has: (_, key) => typeof key === "string" && named(key) != null,
      getOwnPropertyDescriptor: (_, key) => {
        if (typeof key !== "string") return;
        const value = named(key);
        return value == null
          ? undefined
          : { value, enumerable: true, configurable: true, writable: false };
      },
    },
  );
}

function rewritten(
  facts: DateFacts,
  map: (pattern: string) => string,
): DateFacts {
  const styles = (values: Styles): Styles =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, map(value)]),
    ) as Styles;
  const ranges = (
    values: Record<string, Ranges> = {},
  ): Record<string, Ranges> =>
    Object.fromEntries(
      Object.entries(values).map(([key, fields]) => [
        key,
        Object.fromEntries(
          Object.entries(fields).map(([field, value]) => [
            field,
            spaced(value),
          ]),
        ),
      ]),
    );
  return {
    ...facts,
    dateStyles: styles(facts.dateStyles),
    timeStyles: styles(facts.timeStyles),
    glue: styles(facts.glue),
    atTime: styles(facts.atTime),
    formats: Object.fromEntries(
      Object.entries(facts.formats).map(([skeleton, pattern]) => [
        skeleton,
        map(pattern),
      ]),
    ),
    intervals: ranges(facts.intervals),
    intervalSamples: ranges(facts.intervalSamples),
    fallback: map(facts.fallback),
  };
}

function spacedFacts(facts: DateFacts): DateFacts {
  return rewritten(facts, spaced);
}

export const DAY_MARK = "\u{2063}";

export type DayTable = { digits: Array<string>; names: Array<string> };

function markedDays(
  facts: DateFacts,
  register: (table: DayTable) => number,
): DateFacts {
  const marks = new Map<string, string>();
  const days = Object.entries(facts.days ?? {});
  for (const [token, names] of days)
    if (
      names.some(
        (name, index) => name !== numeric(facts, index + 1, token.length),
      )
    ) {
      const index = register({ digits: facts.digits, names });
      marks.set(
        token,
        `${token === "dd" ? "dd" : "d"}'${DAY_MARK}${String.fromCodePoint(0xe0_00 + index)}'`,
      );
    }
  if (marks.size === 0) return facts;
  return rewritten(facts, (pattern) =>
    pattern.replaceAll(PATTERN_FIELD, (token) => marks.get(token) ?? token),
  );
}

function named<T>([narrow, short, long]: Widths<T>): Record<string, T> {
  return { narrow, short, long };
}

function gregorianEras([BC = "", AD = ""]: Array<string>): Record<
  string,
  string
> {
  return { BC, AD };
}

const CALENDAR_KEYS: Record<string, string> = {
  gregorian: "gregory",
  "ethiopic-amete-alem": "ethioaa",
};

const CYCLIC = new Set(["chinese", "dangi"]);

export function calendarKey(type: string): string {
  return CALENDAR_KEYS[type] ?? type;
}

export function calendarType(key: string): string {
  if (key === "islamicc") return "islamic-civil";
  for (const [type, value] of Object.entries(CALENDAR_KEYS))
    if (value === key) return type;
  return key;
}

export function isCyclic(type: string): boolean {
  return CYCLIC.has(type);
}

function leapPatterns(facts: DateFacts): unknown {
  const { leap } = facts;
  if (leap == null) return undefined;
  const pattern = (
    names: Widths<Array<string>>,
    values: Widths<string>,
  ): Record<string, string> =>
    named(
      [0, 1, 2].map((width) => {
        const name = names[width as 0 | 1 | 2][leap.month] ?? "";
        const value = values[width as 0 | 1 | 2];
        return name === "" ? value : value.replace(name, "{0}");
      }) as Widths<string>,
    );
  return {
    format: pattern(facts.months, leap.format),
    standalone: pattern(facts.standaloneMonths, leap.standalone),
    numeric: leap.numeric.replace(
      digitsOf(String(leap.month + 1), facts.digits),
      "{0}",
    ),
  };
}

function calendarFields(facts: DateFacts): Record<string, unknown> {
  return {
    yearNames: facts.yearNames,
    leapMonthPatterns: leapPatterns(facts),
    era: named(facts.eras),
    month: named(facts.months),
    monthStandalone: named(facts.standaloneMonths),
    dateFormat: facts.dateStyles,
    timeFormat: facts.timeStyles,
    dateTimeFormat: facts.glue,
    dateTimeFormatAtTime: facts.atTime,
    intervalFormats: dateIntervals(facts),
    intervalFormatTemplates: intervalTemplates(facts),
  };
}

function dateData(raw: DateFacts, context: Context): unknown {
  const facts = spacedFacts(raw);
  const [narrowEras, shortEras, longEras] = facts.eras;
  const eras = named([
    gregorianEras(narrowEras),
    gregorianEras(shortEras),
    gregorianEras(longEras),
  ]);
  const nu = [...new Set([facts.nu, "latn"])];
  const type = facts.calendar ?? "gregorian";
  const key = calendarKey(type);
  const overlay = type === "gregorian" ? null : context.calendar(type);
  const patch = overlay == null ? null : calendarPatch(overlay, context.days);
  return {
    am: facts.am,
    pm: facts.pm,
    dayPeriods: named(facts.periods),
    dayPeriodRules: dayPeriodRules(context.tables, context.tag),
    weekday: named(facts.weekdays),
    weekdayStandalone: named(facts.standaloneWeekdays),
    era: eras,
    month: named(facts.months),
    timeZoneName: timeZoneNames(context),
    gmtFormat: facts.gmt,
    hourFormat: facts.hourFormat,
    dateFormat: facts.dateStyles,
    timeFormat: facts.timeStyles,
    dateTimeFormat: facts.glue,
    dateTimeFormatAtTime: facts.atTime,
    intervalFormats: dateIntervals(facts),
    intervalFormatTemplates: intervalTemplates(facts),
    hourCycle: facts.hourCycle,
    hourCycle12: facts.hourCycle12,
    hourCycle24: facts.hourCycle24,
    nu,
    ca: patch == null ? ["gregory", "iso8601"] : [key, "gregory", "iso8601"],
    hc: [null, "h11", "h12", "h23", "h24"],
    monthStandalone: named(facts.standaloneMonths),
    formats: {
      gregory: combined(facts),
      ...(patch != null && { [key]: patch.formats }),
    },
    ...(patch != null && { calendarData: { [key]: patch.data } }),
  };
}

export function calendarPatch(
  raw: unknown,
  register: (table: DayTable) => number,
): { formats: Record<string, string>; data: Record<string, unknown> } {
  const facts = markedDays(spacedFacts(raw as DateFacts), register);
  return { formats: combined(facts), data: calendarFields(facts) };
}

export const HOSTED = new Set(["DateTimeFormat"]);

export function assemble(
  name: string,
  facts: unknown,
  context: Context,
): unknown {
  if (name === "DateTimeFormat") return dateData(facts as DateFacts, context);
  return null;
}
