import { legacyNavigation, legacyTiming } from "./timing/legacy.ts";

export {
  PerformanceEntry,
  PerformanceEventTiming,
  PerformanceMark,
  PerformanceMeasure,
  PerformanceNavigationTiming,
  PerformancePaintTiming,
  PerformanceResourceTiming,
  PerformanceServerTiming,
  PerformanceTimingConfidence,
  VisibilityStateEntry,
} from "./timing/entries.ts";
export {
  EventCounts,
  eventCounts,
  legacyNavigation,
  legacyTiming,
  memory,
  PerformanceNavigation,
  PerformanceTiming,
} from "./timing/legacy.ts";
export {
  notify,
  PerformanceObserver,
  PerformanceObserverEntryList,
} from "./timing/observer.ts";
export {
  InteractionContentfulPaint,
  LargestContentfulPaint,
  LayoutShift,
  LayoutShiftAttribution,
  PerformanceElementTiming,
  PerformanceLongAnimationFrameTiming,
  PerformanceLongTaskTiming,
  PerformanceScriptTiming,
  PerformanceSoftNavigation,
  TaskAttributionTiming,
} from "./timing/rendering.ts";
export { entries, mark, measure } from "./timing/user-timing.ts";

export function windowJSON(json: {
  timeOrigin: number;
}): Record<string, unknown> {
  return {
    ...json,
    timing: legacyTiming().toJSON(),
    navigation: legacyNavigation().toJSON(),
  };
}
