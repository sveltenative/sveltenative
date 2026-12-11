import type {
  ContentRecord,
  EntryRecord,
  FrameRecord,
  InteractionRecord,
  PlainRecord,
  Rect,
  ScriptRecord,
  ShiftRecord,
  SoftRecord,
} from "#web/performance";
import { DOMRectReadOnly } from "#web/geometry";
import { idl, illegal } from "#web/idl";
import {
  accessors,
  BASE_KEYS,
  entryOf,
  jsonOf,
  PAINT_KEYS,
  PerformanceEntry,
  PROTOTYPES,
  recordOf,
} from "./entries.ts";

type Attribution = {
  node: object | null;
  previousRect: DOMRectReadOnly;
  currentRect: DOMRectReadOnly;
};

const ELEMENT_KEYS = [
  ...PAINT_KEYS,
  "renderTime",
  "loadTime",
  "intersectionRect",
  "identifier",
  "naturalWidth",
  "naturalHeight",
  "id",
  "url",
];
const CONTENT_KEYS = [
  ...PAINT_KEYS,
  "size",
  "renderTime",
  "loadTime",
  "id",
  "url",
];
const FRAME_KEYS = [
  "renderStart",
  "styleAndLayoutStart",
  "firstUIEventTimestamp",
  "blockingDuration",
  "styleDuration",
  "layoutDuration",
  "scripts",
];
const SCRIPT_KEYS = [
  "invoker",
  "invokerType",
  "windowAttribution",
  "executionStart",
  "forcedStyleAndLayoutDuration",
  "forcedStyleDuration",
  "forcedLayoutDuration",
  "pauseDuration",
  "sourceURL",
  "sourceFunctionName",
  "sourceCharPosition",
];
const ATTRIBUTION_KEYS = [
  "containerType",
  "containerSrc",
  "containerId",
  "containerName",
];

const attributions = new WeakMap<object, Attribution>();
const lists = new WeakMap<object, ReadonlyArray<unknown>>();
const rectangles = new WeakMap<object, DOMRectReadOnly>();

type RecordOf<Type, Candidate = EntryRecord> = Candidate extends {
  entryType: infer Name;
}
  ? Type extends Name
    ? Candidate
    : never
  : never;

function typed<Type extends EntryRecord["entryType"]>(
  type: Type,
): (self: unknown) => RecordOf<Type> {
  return (self) => {
    const record = recordOf(self);
    if (record.entryType !== type) throw illegal();
    return record as RecordOf<Type>;
  };
}

const shiftOf = typed("layout-shift");
const contentOf = typed("largest-contentful-paint");
const elementOf = typed("element");
const taskOf = typed("longtask");
const attributionOf = typed("taskattribution");
const frameOf = typed("long-animation-frame");
const scriptOf = typed("script");
const softOf = typed("soft-navigation");
const interactionOf = typed("interaction-contentful-paint");

function domRect(rect: Rect): DOMRectReadOnly {
  return new DOMRectReadOnly(...rect);
}

function listOf<T>(record: object, build: () => Array<T>): ReadonlyArray<T> {
  let list = lists.get(record) as ReadonlyArray<T> | undefined;
  if (list == null) {
    list = Object.freeze(build());
    lists.set(record, list);
  }
  return list;
}

function connected(element: object | null): object | null {
  return element != null && Reflect.get(element, "isConnected") === true
    ? element
    : null;
}

function exposed(element: object | null): object | null {
  const node = connected(element);
  if (node == null) return null;
  const root: unknown = Reflect.apply(
    Reflect.get(node, "getRootNode") as () => unknown,
    node,
    [],
  );
  return root === Reflect.get(globalThis, "document") ? node : null;
}

function intersectionOf(record: ContentRecord): DOMRectReadOnly {
  let rect = rectangles.get(record);
  if (rect == null) {
    rect = domRect(record.intersection);
    rectangles.set(record, rect);
  }
  return rect;
}

export class LayoutShiftAttribution {
  get node(): object | null {
    return connected(attributionsOf(this).node);
  }

  get previousRect(): DOMRectReadOnly {
    return attributionsOf(this).previousRect;
  }

  get currentRect(): DOMRectReadOnly {
    return attributionsOf(this).currentRect;
  }

  toJSON(): Record<string, unknown> {
    const { previousRect, currentRect } = attributionsOf(this);
    return {
      previousRect: previousRect.toJSON(),
      currentRect: currentRect.toJSON(),
    };
  }
}

function attributionsOf(self: unknown): Attribution {
  const found =
    typeof self === "object" && self != null
      ? attributions.get(self)
      : undefined;
  if (found == null) throw illegal();
  return found;
}

function sourcesOf(record: ShiftRecord): ReadonlyArray<LayoutShiftAttribution> {
  return listOf(record, () =>
    record.sources.map((source) => {
      const attribution = Object.create(
        LayoutShiftAttribution.prototype,
      ) as LayoutShiftAttribution;
      attributions.set(attribution, {
        node: source.node,
        previousRect: domRect(source.previous),
        currentRect: domRect(source.current),
      });
      return attribution;
    }),
  );
}

export class LayoutShift extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    shiftOf(this);
    return jsonOf(this, [
      ...BASE_KEYS,
      "value",
      "hadRecentInput",
      "lastInputTime",
      "sources",
    ]);
  }
}

export class LargestContentfulPaint extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    contentOf(this);
    return jsonOf(this, [...BASE_KEYS, ...CONTENT_KEYS]);
  }
}

export class PerformanceElementTiming extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    elementOf(this);
    return jsonOf(this, [...BASE_KEYS, ...ELEMENT_KEYS]);
  }
}

export class TaskAttributionTiming extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    attributionOf(this);
    return jsonOf(this, [...BASE_KEYS, ...ATTRIBUTION_KEYS]);
  }
}

export class PerformanceLongTaskTiming extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    taskOf(this);
    return jsonOf(this, [...BASE_KEYS, "attribution"]);
  }
}

export class PerformanceScriptTiming extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    scriptOf(this);
    return jsonOf(this, [...BASE_KEYS, ...SCRIPT_KEYS]);
  }
}

export class PerformanceLongAnimationFrameTiming extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    frameOf(this);
    return jsonOf(this, [...BASE_KEYS, ...FRAME_KEYS]);
  }
}

export class InteractionContentfulPaint extends PerformanceEntry {
  override toJSON(): Record<string, unknown> {
    interactionOf(this);
    return jsonOf(this, [
      ...BASE_KEYS,
      ...PAINT_KEYS,
      "interactionId",
      "largestContentfulPaint",
    ]);
  }
}

export class PerformanceSoftNavigation extends PerformanceEntry {
  getLargestInteractionContentfulPaint(): InteractionContentfulPaint {
    return entryOf(softOf(this).largest);
  }

  override toJSON(): Record<string, unknown> {
    softOf(this);
    return jsonOf(this, [
      ...BASE_KEYS,
      ...PAINT_KEYS,
      "navigationType",
      "interactionId",
    ]);
  }
}

const contentTable = {
  renderTime: (record: ContentRecord) => record.renderTime,
  loadTime: (record: ContentRecord) => record.loadTime,
  id: (record: ContentRecord) => record.id,
  url: (record: ContentRecord) => record.url,
  element: (record: ContentRecord) => exposed(record.element),
  paintTime: (record: ContentRecord) => record.paintTime,
  presentationTime: (record: ContentRecord) => record.renderTime,
};

accessors(LayoutShift, shiftOf, {
  value: (record) => record.value,
  hadRecentInput: (record) => record.hadRecentInput,
  lastInputTime: (record) => record.lastInputTime,
  sources: (record) => sourcesOf(record),
});

accessors(LargestContentfulPaint, contentOf, {
  ...contentTable,
  size: (record) => record.size,
});

accessors(PerformanceElementTiming, elementOf, {
  ...contentTable,
  intersectionRect: (record) => intersectionOf(record),
  identifier: (record) => record.identifier,
  naturalWidth: (record) => record.naturalWidth,
  naturalHeight: (record) => record.naturalHeight,
});

accessors(PerformanceLongTaskTiming, taskOf, {
  attribution: (record) =>
    listOf(record, () => {
      const attribution: PlainRecord = {
        entryType: "taskattribution",
        name: "unknown",
        startTime: 0,
        duration: 0,
        navigationId: record.navigationId ?? 0,
      };
      return [entryOf(attribution)];
    }),
});

accessors(TaskAttributionTiming, attributionOf, {
  containerType: () => "window",
  containerSrc: () => "",
  containerId: () => "",
  containerName: () => "",
});

accessors(PerformanceLongAnimationFrameTiming, frameOf, {
  renderStart: (record: FrameRecord) => record.renderStart,
  styleAndLayoutStart: (record: FrameRecord) => record.styleAndLayoutStart,
  firstUIEventTimestamp: (record: FrameRecord) => record.firstUIEventTimestamp,
  blockingDuration: (record: FrameRecord) => record.blockingDuration,
  scripts: (record: FrameRecord) =>
    listOf(record, () => record.scripts.map((script) => entryOf(script))),
  styleDuration: () => 0,
  layoutDuration: () => 0,
  paintTime: () => 0,
  presentationTime: () => 0,
});

accessors(PerformanceScriptTiming, scriptOf, {
  invokerType: (record: ScriptRecord) => record.invokerType,
  invoker: (record: ScriptRecord) => record.invoker,
  executionStart: (record: ScriptRecord) => record.executionStart,
  forcedStyleAndLayoutDuration: () => 0,
  pauseDuration: () => 0,
  sourceURL: () => "",
  sourceFunctionName: (record: ScriptRecord) => record.sourceFunctionName,
  sourceCharPosition: () => -1,
  forcedStyleDuration: () => 0,
  forcedLayoutDuration: () => 0,
  windowAttribution: () => "self",
  window: () => globalThis,
});

accessors(InteractionContentfulPaint, interactionOf, {
  largestContentfulPaint: (record: InteractionRecord) =>
    entryOf(record.content),
  interactionId: (record: InteractionRecord) => record.interactionId,
  paintTime: (record: InteractionRecord) => record.paintTime,
  presentationTime: (record: InteractionRecord) => record.presentationTime,
});

accessors(PerformanceSoftNavigation, softOf, {
  navigationType: (record: SoftRecord) => record.navigationType,
  interactionId: (record: SoftRecord) => record.interactionId,
  paintTime: (record: SoftRecord) => record.paintTime,
  presentationTime: (record: SoftRecord) => record.presentationTime,
});

for (const [type, prototype] of [
  ["layout-shift", LayoutShift.prototype],
  ["largest-contentful-paint", LargestContentfulPaint.prototype],
  ["element", PerformanceElementTiming.prototype],
  ["longtask", PerformanceLongTaskTiming.prototype],
  ["taskattribution", TaskAttributionTiming.prototype],
  ["long-animation-frame", PerformanceLongAnimationFrameTiming.prototype],
  ["script", PerformanceScriptTiming.prototype],
  ["soft-navigation", PerformanceSoftNavigation.prototype],
  ["interaction-contentful-paint", InteractionContentfulPaint.prototype],
] as const)
  PROTOTYPES.set(type, prototype);

for (const type of [
  LayoutShift,
  LayoutShiftAttribution,
  LargestContentfulPaint,
  PerformanceElementTiming,
  PerformanceLongTaskTiming,
  TaskAttributionTiming,
  PerformanceLongAnimationFrameTiming,
  PerformanceScriptTiming,
  PerformanceSoftNavigation,
  InteractionContentfulPaint,
])
  idl(type);
