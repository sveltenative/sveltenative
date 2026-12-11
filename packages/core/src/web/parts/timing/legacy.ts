import type { ResourceRecord } from "#web/performance";
import { idl, illegal } from "#web/idl";
import { bufferOf, clock, eventCounts as counts } from "#web/performance";

const TIMING_KEYS = [
  "connectStart",
  "secureConnectionStart",
  "unloadEventEnd",
  "domainLookupStart",
  "domainLookupEnd",
  "responseStart",
  "connectEnd",
  "responseEnd",
  "requestStart",
  "domLoading",
  "redirectStart",
  "loadEventEnd",
  "domComplete",
  "navigationStart",
  "loadEventStart",
  "domContentLoadedEventEnd",
  "unloadEventStart",
  "redirectEnd",
  "domInteractive",
  "fetchStart",
  "domContentLoadedEventStart",
];

const BUCKETS: Array<number> = [];
const singletons = new WeakSet<object>();

function navigation(): ResourceRecord | null {
  const [record] = bufferOf("navigation");
  return record?.entryType === "navigation" ? record : null;
}

function at(time: number): number {
  return Math.floor(clock.origin + time);
}

export function timingValue(name: string): number {
  const record = navigation();
  const loaded = record?.duration ?? 0;
  switch (name) {
    case "unloadEventStart":
    case "unloadEventEnd":
    case "redirectStart":
    case "redirectEnd": {
      return 0;
    }
    case "secureConnectionStart": {
      return record?.isSecure === true ? at(0) : 0;
    }
    case "requestStart": {
      return at(record?.requestStart ?? 0);
    }
    case "responseStart": {
      return at(record?.responseStart ?? 0);
    }
    case "responseEnd":
    case "domLoading": {
      return at(record?.responseEnd ?? 0);
    }
    case "domInteractive":
    case "domContentLoadedEventStart":
    case "domContentLoadedEventEnd":
    case "domComplete":
    case "loadEventStart":
    case "loadEventEnd": {
      return at(loaded);
    }
    default: {
      return at(0);
    }
  }
}

function singleton(self: unknown): void {
  if (typeof self !== "object" || self == null || !singletons.has(self))
    throw illegal();
}

export class PerformanceTiming {
  toJSON(): Record<string, number> {
    singleton(this);
    const json: Record<string, number> = {};
    for (const key of TIMING_KEYS) json[key] = timingValue(key);
    return json;
  }
}

for (const key of TIMING_KEYS) {
  const get = function (this: unknown): number {
    singleton(this);
    return timingValue(key);
  };
  Object.defineProperty(get, "name", { value: `get ${key}` });
  Object.defineProperty(PerformanceTiming.prototype, key, {
    get,
    enumerable: true,
    configurable: true,
  });
}

export class PerformanceNavigation {
  get type(): number {
    singleton(this);
    return 0;
  }

  get redirectCount(): number {
    singleton(this);
    return 0;
  }

  toJSON(): Record<string, number> {
    return { type: this.type, redirectCount: this.redirectCount };
  }
}

export class EventCounts {
  get size(): number {
    singleton(this);
    return counts.size;
  }

  get(...args: Array<unknown>): number | undefined {
    singleton(this);
    return counts.get(String(args[0]));
  }

  has(...args: Array<unknown>): boolean {
    singleton(this);
    return counts.has(String(args[0]));
  }

  entries(): MapIterator<[string, number]> {
    singleton(this);
    return counts.entries();
  }

  keys(): MapIterator<string> {
    singleton(this);
    return counts.keys();
  }

  values(): MapIterator<number> {
    singleton(this);
    return counts.values();
  }

  forEach(
    callback: (value: number, key: string, map: EventCounts) => void,
    thisArg?: unknown,
  ): void {
    singleton(this);
    for (const [key, value] of counts)
      Reflect.apply(callback, thisArg, [value, key, this]);
  }
}

Object.defineProperty(EventCounts.prototype, Symbol.iterator, {
  value: Object.getOwnPropertyDescriptor(EventCounts.prototype, "entries")
    ?.value as unknown,
  writable: true,
  configurable: true,
});

class MemoryInfo {
  get totalJSHeapSize(): number {
    return quantize(heapStats().total);
  }

  get usedJSHeapSize(): number {
    return quantize(heapStats().used);
  }

  get jsHeapSizeLimit(): number {
    return quantize(4_294_705_152);
  }
}

function heapStats(): { total: number; used: number } {
  const internal: unknown = Reflect.get(globalThis, "HermesInternal");
  const read: unknown =
    typeof internal === "object" && internal != null
      ? Reflect.get(internal, "getInstrumentedStats")
      : null;
  const stats: unknown =
    typeof read === "function" ? Reflect.apply(read, internal, []) : null;
  const value = (key: string): number => {
    const found: unknown =
      typeof stats === "object" && stats != null ? Reflect.get(stats, key) : 0;
    return typeof found === "number" ? found : 0;
  };
  return { total: value("js_heapSize"), used: value("js_allocatedBytes") };
}

function quantize(size: number): number {
  if (BUCKETS.length === 0) {
    let next = Math.fround(10_000_000);
    const scale = Math.fround(Math.exp(Math.log(4_000_000_000 / next) / 100));
    let power = 10 ** (Math.floor(Math.log10(next)) + 1);
    let granularity = power / 1000;
    for (let index = 0; index < 100; index += 1) {
      const current = Math.trunc(next);
      BUCKETS.push(current - (current % granularity));
      next = Math.fround(next * scale);
      if (next < power) continue;

      power *= 10;
      granularity *= 10;
    }
  }
  for (const bucket of BUCKETS) if (size <= bucket) return bucket;
  return BUCKETS.at(-1) ?? 0;
}

const legacy = {
  timing: null as PerformanceTiming | null,
  navigation: null as PerformanceNavigation | null,
  counts: null as EventCounts | null,
};

function branded<T extends object>(prototype: T): T {
  const value = Object.create(prototype) as T;
  singletons.add(value);
  return value;
}

export function legacyTiming(): PerformanceTiming {
  legacy.timing ??= branded(PerformanceTiming.prototype);
  return legacy.timing;
}

export function legacyNavigation(): PerformanceNavigation {
  legacy.navigation ??= branded(PerformanceNavigation.prototype);
  return legacy.navigation;
}

export function eventCounts(): EventCounts {
  legacy.counts ??= branded(EventCounts.prototype);
  return legacy.counts;
}

export function memory(): MemoryInfo {
  return new MemoryInfo();
}

idl(PerformanceTiming);
idl(PerformanceNavigation, {
  TYPE_NAVIGATE: 0,
  TYPE_RELOAD: 1,
  TYPE_BACK_FORWARD: 2,
  TYPE_RESERVED: 255,
});
idl(EventCounts);
idl(MemoryInfo);
