import type { MarkRecord } from "#web/performance";
import { DOMException, missingArguments } from "#web/events";
import { bufferOf, clock, currentTime, queueEntry } from "#web/performance";
import type { PerformanceEntry } from "./entries.ts";
import {
  cloneDetail,
  createMark,
  dictionary,
  entryOf,
  finite,
  TIMING_NAMES,
} from "./entries.ts";
import { timingValue } from "./legacy.ts";

const MARK = "Failed to execute 'mark' on 'Performance': ";
const MEASURE = "Failed to execute 'measure' on 'Performance': ";
const TIMELINE = [
  "resource",
  "first-input",
  "navigation",
  "paint",
  "visibility-state",
  "mark",
  "measure",
  "long-animation-frame",
  "soft-navigation",
];

export function mark(args: Array<unknown>): PerformanceEntry {
  const record = createMark(args, MARK);
  queueEntry(record);
  return entryOf(record);
}

function markTime(name: string): number {
  if (TIMING_NAMES.has(name)) {
    if (!clock.isWindow)
      throw new TypeError(
        `${MEASURE}When converting a mark name ('${name}') to a timestamp given a name that is a read only attribute in the PerformanceTiming interface, the global object has to be a Window object.`,
      );
    const value = timingValue(name);
    if (value === 0)
      throw new DOMException(
        `${MEASURE}'${name}' is empty: either the event hasn't happened yet, or it would provide cross-origin timing information.`,
        "InvalidAccessError",
      );
    return value - timingValue("navigationStart");
  }
  const marks = bufferOf("mark");
  for (let index = marks.length - 1; index >= 0; index -= 1) {
    const found = marks[index];
    if (found?.name === name) return found.startTime;
  }
  throw new DOMException(
    `${MEASURE}The mark '${name}' does not exist.`,
    "SyntaxError",
  );
}

function timeMember(
  options: object | null,
  key: string,
): string | number | undefined {
  const value: unknown =
    options == null ? undefined : Reflect.get(options, key);
  if (value === undefined) return undefined;
  if (typeof value === "number")
    return finite(
      value,
      `${MEASURE}Failed to read the '${key}' property from 'PerformanceMeasureOptions': `,
    );
  return String(value);
}

type MeasureOptions = {
  detail: unknown;
  duration: number | undefined;
  end: string | number | undefined;
  start: string | number | undefined;
};

function readMeasureOptions(options: object | null): MeasureOptions {
  const detail: unknown =
    options == null ? undefined : Reflect.get(options, "detail");
  const duration: unknown =
    options == null ? undefined : Reflect.get(options, "duration");
  return {
    detail,
    duration:
      duration === undefined
        ? undefined
        : finite(
            duration,
            `${MEASURE}Failed to read the 'duration' property from 'PerformanceMeasureOptions': `,
          ),
    end: timeMember(options, "end"),
    start: timeMember(options, "start"),
  };
}

function checkMeasureOptions(
  { detail, duration, end, start }: MeasureOptions,
  endMark: unknown,
): void {
  if (
    detail === undefined &&
    duration === undefined &&
    end === undefined &&
    start === undefined
  )
    return;
  const prefix = `${MEASURE}If a non-empty PerformanceMeasureOptions object was passed, `;
  if (endMark !== undefined)
    throw new TypeError(`${prefix}|end_mark| must not be passed.`);
  if (start === undefined && end === undefined)
    throw new TypeError(
      `${prefix}at least one of its 'start' or 'end' properties must be present.`,
    );
  if (start !== undefined && duration !== undefined && end !== undefined)
    throw new TypeError(
      `${prefix}it must not have all of its 'start', 'duration', and 'end' properties defined`,
    );
}

function timeOf(name: string, mark: string | number): number {
  if (typeof mark === "string") return markTime(mark);
  if (mark < 0)
    throw new TypeError(
      `${MEASURE}'${name}' cannot have a negative time stamp.`,
    );
  return mark;
}

function endTimeOf(
  name: string,
  { duration, end, start }: MeasureOptions,
  endMark: unknown,
): number {
  if (endMark !== undefined) return timeOf(name, String(endMark));
  if (end !== undefined) return timeOf(name, end);
  if (start !== undefined && duration !== undefined)
    return timeOf(name, start) + duration;
  return currentTime();
}

export function measure(args: Array<unknown>): PerformanceEntry {
  if (args.length === 0) throw missingArguments("Performance", 1, 0, "measure");
  const name = String(args[0]);
  const [, startOrOptions, endMark] = args;
  const isOptions =
    startOrOptions == null ||
    typeof startOrOptions === "object" ||
    typeof startOrOptions === "function";
  const options = readMeasureOptions(
    isOptions
      ? dictionary(startOrOptions, MEASURE, "PerformanceMeasureOptions")
      : null,
  );
  checkMeasureOptions(options, endMark);
  const endTime = endTimeOf(name, options, endMark);
  const { duration, end, start } = options;
  let startTime = 0;
  if (start !== undefined) startTime = timeOf(name, start);
  else if (duration !== undefined && end !== undefined)
    startTime = endTime - duration;
  else if (!isOptions) startTime = timeOf(name, String(startOrOptions));
  const record: MarkRecord = {
    entryType: "measure",
    name,
    startTime,
    duration: endTime - startTime,
    detail: cloneDetail(options.detail, MEASURE),
  };
  queueEntry(record);
  return entryOf(record);
}

export function entries(
  name: string | null,
  type: string | null,
): Array<PerformanceEntry> {
  const types =
    type == null ? TIMELINE : TIMELINE.filter((key) => key === type);
  const found = [];
  for (const key of types)
    for (const record of bufferOf(key))
      if (name == null || record.name === name) found.push(record);
  return found
    .toSorted((a, b) => a.startTime - b.startTime)
    .map((record) => entryOf(record));
}
