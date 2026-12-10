const DAY = 86_400_000;
const WEEK = 7 * DAY;
const MAX_TIME = 8.64e15;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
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
  return `${out} ${hours < 12 ? "AM" : "PM"}`;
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
const MAX_YEAR = 275_760;
const EMPTY_MONTH = "-".repeat(9);

function field(shown: string, ...widths: Array<string>): string {
  return FIELD + [shown, ...widths].join(FIELD);
}

function yearOf(type: string, value: number): number {
  if (type === "month") return 1970 + Math.floor(value / 12);
  return new Date(type === "week" ? value + 3 * DAY : value).getUTCFullYear();
}

function yearField(
  year: number | null,
  placeholder: string,
  maxYear: number,
): string {
  return field(
    year == null ? placeholder : pad(year, 4),
    placeholder,
    pad(maxYear, 4),
  );
}

function dateFields(day: number | null, maxYear: number): Array<string> {
  const date = day == null ? null : new Date(day);
  return [
    field(date == null ? "mm" : pad(date.getUTCMonth() + 1), "mm", "12"),
    "/",
    field(date == null ? "dd" : pad(date.getUTCDate()), "dd", "31"),
    "/",
    yearField(date?.getUTCFullYear() ?? null, "yyyy", maxYear),
  ];
}

function clockFields(
  offset: number | null,
  range: TemporalRange,
): Array<string> {
  const minimum = range.min ?? 0;
  const step = range.step ?? 60_000;
  const isOff = (unit: number): boolean =>
    (offset != null && offset % unit !== 0) ||
    minimum % unit !== 0 ||
    step % unit !== 0;
  const hours = offset == null ? null : Math.floor(offset / 3_600_000);
  const unit = (value: number, size: number, length = 2): string | null =>
    offset == null ? null : pad(Math.floor(offset / size) % value, length);
  const fields = [
    field(
      hours == null ? "--" : pad(hours % 12 === 0 ? 12 : hours % 12),
      "--",
      "12",
    ),
    ":",
    field(unit(60, 60_000) ?? "--", "--", "59"),
  ];
  if (isOff(60_000))
    fields.push(":", field(unit(60, 1000) ?? "--", "--", "59"));
  if (isOff(1000))
    fields.push(".", field(unit(1000, 1, 3) ?? "---", "---", "999"));
  const meridiem = hours == null ? "--" : hours < 12 ? "AM" : "PM";
  fields.push(" ", field(meridiem, "AM", "PM", "--"));
  return fields;
}

export function pickerLabel(
  type: string,
  text: string,
  attributes: Pick<ReadonlyMap<string, string>, "get">,
): string {
  const value = parseTemporal(type, text);
  const range = temporalRange(type, attributes, null);
  const maxYear = range.max == null ? MAX_YEAR : yearOf(type, range.max);
  const offset = value == null ? null : ((value % DAY) + DAY) % DAY;
  const year = value == null ? null : yearOf(type, value);
  switch (type) {
    case "date": {
      return dateFields(value, maxYear).join(SEGMENT);
    }
    case "datetime-local": {
      const day = value == null || offset == null ? null : value - offset;
      return [
        ...dateFields(day, maxYear),
        ", ",
        ...clockFields(offset, range),
      ].join(SEGMENT);
    }
    case "month": {
      const month =
        value == null ? EMPTY_MONTH : MONTHS[((value % 12) + 12) % 12]!;
      return [
        field(month, ...MONTHS, EMPTY_MONTH),
        " ",
        yearField(year, "----", maxYear),
      ].join(SEGMENT);
    }
    case "week": {
      const week =
        value == null || year == null
          ? "--"
          : pad(Math.round((value - weekOne(year)) / WEEK) + 1);
      return [
        "Week ",
        field(week, "--", "53"),
        ", ",
        yearField(year, "----", maxYear),
      ].join(SEGMENT);
    }
    default: {
      return clockFields(value, range).join(SEGMENT);
    }
  }
}
