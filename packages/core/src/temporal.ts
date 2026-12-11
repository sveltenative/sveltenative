import type { DateLocale } from "./date-locale.ts";
import type { Profile } from "./profile.ts";
import { EN_US_LOCALE } from "./date-locale.ts";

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

export function formatTemporal(
  type: string,
  value: number,
  isSecondShown = false,
): string {
  return chooserText(type, value, "android", EN_US_LOCALE, isSecondShown);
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

const SAMPLE = "\u{1E}";
const DIGIT = "\u{1F}";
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

function patternFor(
  type: string,
  locale: DateLocale,
  profile: Profile,
  hasSeconds: boolean,
): [pattern: string, fallback: string] {
  const isIos = profile === "ios";
  switch (type) {
    case "date": {
      return [isIos ? locale.mediumDate : locale.date, "yyyy-MM-dd"];
    }
    case "month": {
      return [locale.month, "yyyy-MM"];
    }
    case "week": {
      return [
        isIos ? locale.week.replace("ww", "w") : locale.week,
        "yyyy-'W'ww",
      ];
    }
    case "time": {
      return hasSeconds && !isIos
        ? [locale.timeWithSeconds, "HH:mm:ss"]
        : [locale.time, "HH:mm"];
    }
    default: {
      if (isIos) return [locale.mediumDateTime, "yyyy-MM-dd'T'HH:mm"];
      return hasSeconds
        ? [locale.dateTimeWithSeconds, "yyyy-MM-dd'T'HH:mm:ss"]
        : [locale.dateTime, "yyyy-MM-dd'T'HH:mm"];
    }
  }
}

function tokensFor(
  type: string,
  locale: DateLocale,
  profile: Profile,
  hasSeconds: boolean,
): Array<Token> {
  const [pattern, fallback] = patternFor(type, locale, profile, hasSeconds);
  const parsed = tokenize(pattern);
  return parsed != null && isValid(type, parsed)
    ? parsed
    : (tokenize(fallback) ?? []);
}

function months(
  locale: DateLocale,
  letter: string,
  count: number,
): Array<string> {
  if (letter === "L")
    return count === 4 ? locale.standaloneMonths : locale.shortStandaloneMonths;
  return count === 4 ? locale.months : locale.shortMonths;
}

function formatted(
  tokens: Array<Token>,
  parts: Parts,
  locale: DateLocale,
  profile: Profile,
): string {
  const isAndroid = profile === "android";
  const number = (value: number, count: number): string =>
    pad(value, count).replaceAll(
      /\d/g,
      (digit) => locale.digits[Number(digit)] ?? digit,
    );
  const hour = parts.hour;
  const month = (letter: string, count: number): string =>
    count < 3
      ? number(parts.month + 1, isAndroid ? 2 : count)
      : (months(locale, letter, count)[parts.month] ?? "");
  const period = (): string => locale.periods[Number(hour >= 12)] ?? "";
  const fields: Record<string, (count: number) => string> = {
    d: (count) => number(parts.day, isAndroid ? 2 : count),
    h: (count) => number(hour % 12 || 12, count),
    K: (count) => number(hour % 12, count),
    H: (count) => number(hour, count),
    k: (count) => number(hour || 24, count),
    m: (count) => number(parts.minute, count),
    s: (count) =>
      number(parts.second, count) +
      (parts.millisecond === 0
        ? ""
        : locale.decimal + number(parts.millisecond, 3)),
    w: (count) => number(parts.week, count),
    y: (count) =>
      isAndroid || count !== 2
        ? number(parts.year, isAndroid ? 4 : count)
        : number(parts.year % 100, 2),
    M: (count) => month("M", count),
    L: (count) => month("L", count),
    a: period,
    b: period,
    B: period,
  };
  let out = "";
  for (const token of tokens)
    out +=
      typeof token === "string"
        ? token
        : (fields[token.letter]?.(token.count) ?? "");
  return out;
}

function chooserText(
  type: string,
  value: number,
  profile: Profile,
  locale: DateLocale,
  isSecondShown = false,
): string {
  const parts = partsOf(type, value);
  const hasSeconds =
    isSecondShown || (parts != null && parts.second + parts.millisecond > 0);
  return parts == null
    ? ""
    : formatted(
        tokensFor(type, locale, profile, hasSeconds),
        parts,
        locale,
        profile,
      );
}

function samples(type: string, locale: DateLocale): Array<string> {
  const tokens = tokensFor(type, locale, "ios", false);
  const isNamed = tokens.some(
    (token) =>
      typeof token !== "string" &&
      "ML".includes(token.letter) &&
      token.count >= 3,
  );
  const ascii = { ...locale, digits: [..."0123456789"] };
  const out = new Set<string>();
  for (let month = isNamed ? 0 : 9; month < (isNamed ? 12 : 10); month++)
    for (const hour of [10, 22])
      out.add(
        formatted(
          tokens,
          {
            year: 2025,
            month,
            day: 19,
            week: 50,
            hour,
            minute: 55,
            second: 0,
            millisecond: 0,
          },
          ascii,
          "ios",
        ),
      );
  return [...out];
}

export function chooserLabel(
  type: string,
  text: string,
  profile: Profile,
  locale: DateLocale = EN_US_LOCALE,
): string {
  const value = parseTemporal(type, text);
  const shown = value == null ? "" : chooserText(type, value, profile, locale);
  if (profile === "android") return shown;
  return [shown, locale.digits.join(DIGIT), ...samples(type, locale)].join(
    SAMPLE,
  );
}
