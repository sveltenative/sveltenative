import type { DateLocale } from "./date-locale.ts";
import { EN_US_LOCALE, MONTHS } from "./date-locale.ts";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const MAX_TIME = 8.64e15;
const DATE = /^(\d{4,})-(\d\d)-(\d\d)$/;
const MONTH = /^(\d{4,})-(\d\d)$/;
const WEEK_PATTERN = /^(\d{4,})-W(\d\d)$/;
const TIME = /^(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/;

type Stepping = {
  scale: number;
  step: number;
  base: number;
  isIntegral: boolean;
};

const STEPPING: Record<string, Stepping> = {
  date: { scale: DAY, step: 1, base: 0, isIntegral: true },
  month: { scale: 1, step: 1, base: 0, isIntegral: true },
  week: { scale: WEEK, step: 1, base: -3 * DAY, isIntegral: true },
  time: { scale: 1000, step: 60, base: 0, isIntegral: false },
  "datetime-local": { scale: 1000, step: 60, base: 0, isIntegral: false },
};

export function isTemporal(type: string): boolean {
  return Object.hasOwn(STEPPING, type);
}

function utc(year: number, month: number, day: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date.getTime();
}

function daysIn(year: number, month: number): number {
  return new Date(utc(year, month + 1, 0)).getUTCDate();
}

function weekOne(year: number): number {
  const fourth = utc(year, 0, 4);
  return fourth - ((new Date(fourth).getUTCDay() + 6) % 7) * DAY;
}

function weeksIn(year: number): number {
  return Math.round((weekOne(year + 1) - weekOne(year)) / WEEK);
}

function parseDate(text: string): number | null {
  const match = DATE.exec(text);
  if (match == null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (
    year < 1 ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > daysIn(year, month)
  )
    return null;
  const time = utc(year, month, day);
  return time > MAX_TIME ? null : time;
}

function parseTime(text: string): number | null {
  const match = TIME.exec(text);
  if (match == null) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  const fraction = Number((match[4] ?? "").padEnd(3, "0"));
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction;
}

export function parseTemporal(type: string, text: string): number | null {
  switch (type) {
    case "date": {
      return parseDate(text);
    }
    case "month": {
      const match = MONTH.exec(text);
      const year = Number(match?.[1]);
      const month = Number(match?.[2]);
      if (match == null || year < 1 || month < 1 || month > 12) return null;
      return (year - 1970) * 12 + month - 1;
    }
    case "week": {
      const match = WEEK_PATTERN.exec(text);
      const year = Number(match?.[1]);
      const week = Number(match?.[2]);
      if (match == null || year < 1 || week < 1 || week > weeksIn(year))
        return null;
      return weekOne(year) + (week - 1) * WEEK;
    }
    case "time": {
      return parseTime(text);
    }
    case "datetime-local": {
      const [date = "", time = "", ...rest] = text.split(/[T ]/);
      const day = parseDate(date);
      const offset = parseTime(time);
      if (day == null || offset == null || rest.length > 0) return null;
      return day + offset;
    }
    default: {
      return null;
    }
  }
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

function timeString(offset: number): string {
  const milliseconds = offset % 1000;
  const seconds = Math.floor(offset / 1000) % 60;
  const minutes = Math.floor(offset / 60_000) % 60;
  const hours = Math.floor(offset / 3_600_000);
  let out = `${pad(hours)}:${pad(minutes)}`;
  if (seconds === 0 && milliseconds === 0) return out;
  out += `:${pad(seconds)}`;
  if (milliseconds === 0) return out;
  return `${out}.${pad(milliseconds, 3).replace(/0+$/, "")}`;
}

function dateString(time: number): string {
  const date = new Date(time);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function serializeTemporal(type: string, value: number): string {
  if (type === "month") {
    const year = 1970 + Math.floor(value / 12);
    const month = ((value % 12) + 12) % 12;
    const time = utc(year, month, 1);
    return year < 1 || Number.isNaN(time) || time > MAX_TIME
      ? ""
      : `${pad(year, 4)}-${pad(month + 1)}`;
  }
  const offset = ((Math.floor(value) % DAY) + DAY) % DAY;
  if (type === "time") return timeString(offset);
  const day = Math.floor(value) - offset;
  if (day < utc(1, 0, 1) || day > MAX_TIME) return "";
  if (type === "date") return dateString(day);
  if (type === "datetime-local")
    return `${dateString(day)}T${timeString(offset)}`;
  const monday = day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
  const year = new Date(monday + 3 * DAY).getUTCFullYear();
  const week = Math.round((monday - weekOne(year)) / WEEK) + 1;
  return `${pad(year, 4)}-W${pad(week)}`;
}

export function dateTemporal(type: string, time: number): number | null {
  if (Number.isNaN(time)) return null;
  if (type !== "month") return time;
  const date = new Date(time);
  return (date.getUTCFullYear() - 1970) * 12 + date.getUTCMonth();
}

export function sanitizeTemporal(type: string, text: string): string {
  const value = parseTemporal(type, text);
  if (value == null) return "";
  if (type !== "datetime-local") return text;
  return `${text.slice(0, text.search(/[T ]/))}T${timeString(((value % DAY) + DAY) % DAY)}`;
}

function clockText(offset: number, isSecondShown: boolean): string {
  const milliseconds = offset % 1000;
  const seconds = Math.floor(offset / 1000) % 60;
  const minutes = Math.floor(offset / 60_000) % 60;
  const hours = Math.floor(offset / 3_600_000);
  let out = `${hours % 12 === 0 ? 12 : hours % 12}:${pad(minutes)}`;
  if (isSecondShown || seconds !== 0 || milliseconds !== 0)
    out += `:${pad(seconds)}`;
  if (milliseconds !== 0) out += `.${pad(milliseconds, 3)}`;
  return `${out}\u{202F}${hours < 12 ? "AM" : "PM"}`;
}

function dayText(time: number): string {
  const date = new Date(time);
  return `${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/${pad(date.getUTCFullYear(), 4)}`;
}

export function formatTemporal(
  type: string,
  value: number,
  isSecondShown = false,
): string {
  switch (type) {
    case "date": {
      return dayText(value);
    }
    case "month": {
      const year = 1970 + Math.floor(value / 12);
      return `${MONTHS[((value % 12) + 12) % 12]} ${year}`;
    }
    case "week": {
      const thursday = new Date(value + 3 * DAY);
      const year = thursday.getUTCFullYear();
      const week = Math.round((value - weekOne(year)) / WEEK) + 1;
      return `Week ${pad(week)}, ${year}`;
    }
    case "time": {
      return clockText(value, isSecondShown);
    }
    default: {
      const offset = ((value % DAY) + DAY) % DAY;
      return `${dayText(value - offset)}, ${clockText(offset, isSecondShown)}`;
    }
  }
}

export type TemporalRange = {
  min: number | null;
  max: number | null;
  step: number | null;
  base: number;
};

export function temporalRange(
  type: string,
  attributes: Pick<ReadonlyMap<string, string>, "get">,
  defaultValue: string | null,
): TemporalRange {
  const stepping = STEPPING[type] ?? STEPPING.date!;
  const min = parseTemporal(type, attributes.get("min") ?? "");
  const max = parseTemporal(type, attributes.get("max") ?? "");
  const raw = attributes.get("step")?.trim() ?? "";
  const parsed = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw)
    ? Number(raw)
    : NaN;
  let step: number | null =
    Number.isFinite(parsed) && parsed > 0 ? parsed : stepping.step;
  if (stepping.isIntegral) step = Math.max(1, Math.round(step));
  if (raw.toLowerCase() === "any") step = null;
  return {
    min,
    max,
    step: step == null ? null : step * stepping.scale,
    base: min ?? parseTemporal(type, defaultValue ?? "") ?? stepping.base,
  };
}

const FIELD = "\u{1E}";
const SEGMENT = "\u{1F}";
const RTL = "\u{1D}";
const MAX_YEAR = 275_760;
const NEUTRAL = /^[\s\p{P}\p{S}]/u;
const SEPARATOR =
  /^[,./:\u{A0}\u{60C}\u{202F}\u{2044}+\-\u{2212}#%\u{B0}\u{B1}\u{2030}-\u{2034}\p{Sc}]/u;
const INVALID = /[fijlnoptCIJNPRT]/;
const TOKEN = /''|'((?:[^']|'')+)'|([A-Za-z])\2*|[^A-Za-z']+|'/gu;

type Token = string | { letter: string; count: number };

type Parts = Record<
  | "year"
  | "month"
  | "day"
  | "week"
  | "hour"
  | "minute"
  | "second"
  | "millisecond",
  number
>;

type Span = [low: number, high: number];

function tokenize(pattern: string): Array<Token> | null {
  const tokens: Array<Token> = [];
  let literal = "";
  for (const [match, quoted, letter] of pattern.matchAll(TOKEN)) {
    if (match === "'") return null;
    if (letter == null) {
      literal +=
        match === "''" ? "'" : (quoted?.replaceAll("''", "'") ?? match);
      continue;
    }
    if (INVALID.test(letter)) return null;
    if (literal !== "") tokens.push(literal);
    literal = "";
    tokens.push({ letter, count: match.length });
  }
  if (literal !== "") tokens.push(literal);
  return tokens;
}

function isValid(type: string, tokens: Array<Token>): boolean {
  const letters = new Set<string>();
  for (const token of tokens)
    if (typeof token !== "string") letters.add(token.letter);
  const hasLetter = (set: string): boolean =>
    [...set].some((letter) => letters.has(letter));
  const hasDate = hasLetter("y") && hasLetter("ML");
  const hasTime = hasLetter("hHkK") && hasLetter("m") && hasLetter("abBHk");
  switch (type) {
    case "date": {
      return hasDate && hasLetter("d");
    }
    case "month": {
      return hasDate;
    }
    case "week": {
      return hasLetter("y") && hasLetter("w");
    }
    case "time": {
      return hasTime;
    }
    default: {
      return hasDate && hasLetter("d") && hasTime;
    }
  }
}

function partsOf(type: string, value: number | null): Parts | null {
  if (value == null) return null;
  const time =
    type === "month"
      ? utc(1970 + Math.floor(value / 12), ((value % 12) + 12) % 12, 1)
      : value;
  const date = new Date(time);
  const weekYear = new Date(time + 3 * DAY).getUTCFullYear();
  return {
    year: type === "week" ? weekYear : date.getUTCFullYear(),
    month: date.getUTCMonth(),
    day: date.getUTCDate(),
    week: Math.round((time - weekOne(weekYear)) / WEEK) + 1,
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
  };
}

function graphemes(text: string): number {
  let count = 0;
  for (const character of text)
    if (!/[\p{M}\u{200D}]/u.test(character)) count += 1;
  return count;
}

function field(shown: string, ...widths: Array<string>): string {
  return FIELD + [shown, ...widths].join(FIELD);
}

function patternFor(
  type: string,
  locale: DateLocale,
  hasSeconds: boolean,
): [pattern: string, fallback: string] {
  switch (type) {
    case "date": {
      return [locale.date, "yyyy-MM-dd"];
    }
    case "month": {
      return [locale.month, "yyyy-MM"];
    }
    case "week": {
      return [locale.week, "yyyy-'W'ww"];
    }
    case "time": {
      return hasSeconds
        ? [locale.timeWithSeconds, "HH:mm:ss"]
        : [locale.time, "HH:mm"];
    }
    default: {
      const pattern = hasSeconds ? locale.dateTimeWithSeconds : locale.dateTime;
      return [
        locale.isRtl ? pattern.replaceAll("\u{60C}", "") : pattern,
        hasSeconds ? "yyyy-MM-dd'T'HH:mm:ss" : "yyyy-MM-dd'T'HH:mm",
      ];
    }
  }
}

function twelveHours([low, high]: Span): Span {
  if (high >= 12 && low < 12) return [1, 12];
  const shift = low >= 12 ? 12 : 0;
  const span: Span = [low - shift || 12, high - shift || 12];
  return span[0] > span[1] ? [1, 12] : span;
}

function elevenHours([low, high]: Span): Span {
  if (high < 12) return [low, high];
  return low >= 12 ? [low - 12, high - 12] : [0, 11];
}

function dayHours([low, high]: Span): Span {
  const span: Span = [low === 0 ? 24 : low, high === 0 ? 24 : high];
  return span[0] > span[1] ? [1, 24] : span;
}

export function pickerLabel(
  type: string,
  text: string,
  attributes: Pick<ReadonlyMap<string, string>, "get">,
  locale: DateLocale = EN_US_LOCALE,
): string {
  const value = parseTemporal(type, text);
  const range = temporalRange(type, attributes, null);
  const date = partsOf(type, value);
  const min = partsOf(type, range.min);
  const max = partsOf(type, range.max);
  const base = range.min ?? 0;
  const step = range.step ?? 60_000;
  const isOff = (unit: number): boolean =>
    (value != null && value % unit !== 0) ||
    base % unit !== 0 ||
    step % unit !== 0;
  const hasMilliseconds = isOff(1000);
  const isSameYear = min != null && min.year === max?.year;
  const narrow = (isAllowed: boolean, key: keyof Parts, fallback: Span): Span =>
    isAllowed && min != null && max != null && min[key] <= max[key]
      ? [min[key], max[key]]
      : fallback;
  const isDated = type === "date" || type === "datetime-local";
  const days = narrow(
    isDated && min?.month === max?.month && isSameYear,
    "day",
    [1, 31],
  );
  const hours = narrow(type === "time" || days[0] === days[1], "hour", [0, 23]);
  const minutes = narrow(hours[0] === hours[1], "minute", [0, 59]);
  const seconds = narrow(minutes[0] === minutes[1], "second", [0, 59]);
  const milliseconds = narrow(
    seconds[0] === seconds[1],
    "millisecond",
    [0, 999],
  );
  const [low, high] = narrow(isSameYear, "month", [0, 11]);
  const months: Span = [low + 1, high + 1];
  const weeks = narrow(isSameYear, "week", [1, 53]);
  const years: Span = [min?.year ?? 1, max?.year ?? MAX_YEAR];
  if (years[0] > years[1]) years.reverse();
  const [pattern, fallback] = patternFor(type, locale, isOff(60_000));
  const parsed = tokenize(pattern);
  const tokens =
    parsed != null && isValid(type, parsed)
      ? parsed
      : (tokenize(fallback) ?? []);

  const formatted = (number: number, maximum: number): string =>
    pad(number, maximum > 999 ? 4 : maximum > 99 ? 3 : 2).replaceAll(
      /\d/g,
      (digit) => locale.digits[Number(digit)] ?? digit,
    );
  const numeric = (
    number: number | null,
    placeholder: string,
    [, maximum]: Span,
  ): string => {
    const shown = number == null ? placeholder : formatted(number, maximum);
    return field(
      locale.isRtl ? `\u{202D}${shown}\u{202C}` : shown,
      placeholder,
      formatted(maximum, maximum),
    );
  };
  const symbolic = (index: number | null, symbols: Array<string>): string => {
    let longest = 0;
    for (const symbol of symbols)
      longest = Math.max(longest, graphemes(symbol));
    const empty = "-".repeat(longest);
    return field(
      index == null ? empty : (symbols[index] ?? empty),
      ...symbols,
      empty,
    );
  };
  const months12 = (letter: string, count: number): Array<string> => {
    if (letter === "L")
      return count === 4
        ? locale.standaloneMonths
        : locale.shortStandaloneMonths;
    return count === 4 ? locale.months : locale.shortMonths;
  };
  const at = (key: keyof Parts): number | null => date?.[key] ?? null;
  const clock = (convert: (hour: number) => number): number | null => {
    const hour = at("hour");
    return hour == null ? null : convert(hour);
  };
  const numbers: Record<string, () => string> = {
    d: () => numeric(at("day"), locale.day, days),
    h: () =>
      numeric(
        clock((hour) => hour % 12 || 12),
        "--",
        twelveHours(hours),
      ),
    K: () =>
      numeric(
        clock((hour) => hour % 12),
        "--",
        elevenHours(hours),
      ),
    H: () => numeric(at("hour"), "--", hours),
    k: () =>
      numeric(
        clock((hour) => (hour === 0 ? 24 : hour)),
        "--",
        dayHours(hours),
      ),
    m: () => numeric(at("minute"), "--", minutes),
    S: () => numeric(at("millisecond"), "---", milliseconds),
    w: () => numeric(at("week"), "--", weeks),
    y: () => numeric(at("year"), isDated ? locale.year : "----", years),
  };
  const segments: Array<string> = [];
  const literal = (text: string): void => {
    const isNeutral = !SEPARATOR.test(text) && NEUTRAL.test(text);
    segments.push(isNeutral && locale.isRtl ? `\u{200F}${text}` : text);
  };
  const visit = (letter: string, count: number): void => {
    const simple = numbers[letter];
    if (simple != null) {
      segments.push(simple());
    } else if (letter === "s") {
      segments.push(numeric(at("second"), "--", seconds));
      if (hasMilliseconds) {
        literal(locale.decimal);
        visit("S", 3);
      }
    } else if (letter === "M" || letter === "L") {
      const month = at("month");
      segments.push(
        count < 3
          ? numeric(
              month == null ? null : month + 1,
              isDated ? locale.monthField : "--",
              months,
            )
          : symbolic(month, months12(letter, count)),
      );
    } else if ("abB".includes(letter)) {
      segments.push(
        symbolic(
          clock((hour) => Number(hour >= 12)),
          locale.periods,
        ),
      );
    }
  };
  for (const token of tokens) {
    if (typeof token === "string") literal(token);
    else visit(token.letter, token.count);
  }
  return (locale.isRtl ? RTL : "") + segments.join(SEGMENT);
}
