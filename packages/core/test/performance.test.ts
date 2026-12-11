import { expect, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

installWindow();

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });
}

it("times marks and measures against the time origin, with Chromium's errors", async () => {
  const app = render(Counter);
  expect(String(performance)).toBe("[object Performance]");
  expect(performance.now()).toBeGreaterThanOrEqual(0);
  expect(performance.now()).toBeLessThan(60_000);
  expect(
    Math.abs(performance.timeOrigin + performance.now() - Date.now()),
  ).toBeLessThan(50);
  const mark = performance.mark("start", { detail: { step: 1 } });
  expect(mark).toBeInstanceOf(PerformanceMark);
  expect(mark.detail).toEqual({ step: 1 });
  expect(mark.detail).toBe(mark.detail);
  performance.mark("end", { startTime: mark.startTime + 5 });
  const measure = performance.measure("span", "start", "end");
  expect(measure.duration).toBeCloseTo(5);
  expect(performance.getEntriesByName("span", "measure")).toEqual([measure]);
  expect(() => performance.mark("navigationStart")).toThrow(
    "Failed to execute 'mark' on 'Performance': 'navigationStart' is part of the PerformanceTiming interface, and cannot be used as a mark name.",
  );
  expect(() => performance.measure("x", "missing")).toThrow(
    "Failed to execute 'measure' on 'Performance': The mark 'missing' does not exist.",
  );
  expect(() => new PerformanceMark("y", { startTime: -1 })).toThrow(
    "Failed to construct 'PerformanceMark': 'y' cannot have a negative start time.",
  );
  expect(() => Reflect.construct(Performance, [])).toThrow(
    "Failed to construct 'Performance': Illegal constructor",
  );
  expect(performance.measure("nav", "navigationStart").startTime).toBe(0);
  performance.clearMarks();
  performance.clearMeasures();
  expect(performance.getEntriesByType("mark")).toEqual([]);
  const [navigation] = performance.getEntriesByType("navigation");
  expect(navigation).toBeInstanceOf(PerformanceNavigationTiming);
  expect(navigation?.toJSON()).toMatchObject({
    entryType: "navigation",
    startTime: 0,
    type: "navigate",
    initiatorType: "navigation",
  });
  const json: unknown = performance.toJSON();
  expect(json).toMatchObject({
    timing: { navigationStart: Math.floor(performance.timeOrigin) },
    navigation: { type: 0, redirectCount: 0 },
  });
  expect(Object.keys(json as object)).toEqual([
    "timeOrigin",
    "timing",
    "navigation",
  ]);
  await app.destroy();
});

it("delivers entries to observers, buffered or not, with the dropped count on the first callback", async () => {
  const app = render(Counter);
  expect(PerformanceObserver.supportedEntryTypes).toEqual([
    "event",
    "first-input",
    "mark",
    "measure",
    "navigation",
    "paint",
    "resource",
    "visibility-state",
  ]);
  performance.mark("before");
  const seen: Array<[Array<string>, unknown]> = [];
  const observer = new PerformanceObserver(
    (
      list: PerformanceObserverEntryList,
      self: PerformanceObserver,
      options?: unknown,
    ) => {
      expect(self).toBe(observer);
      seen.push([list.getEntries().map((entry) => entry.name), options]);
    },
  );
  observer.observe({ type: "mark", buffered: true });
  performance.mark("after");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(seen).toEqual([[["before", "after"], { droppedEntriesCount: 0 }]]);
  performance.mark("later");
  expect(observer.takeRecords().map((entry) => entry.name)).toEqual(["later"]);
  expect(() => observer.observe({ entryTypes: ["mark"] })).toThrow(
    "Failed to execute 'observe' on 'PerformanceObserver': This PerformanceObserver has performed observe({type:...}, therefore it cannot perform observe({entryTypes:...})",
  );
  observer.disconnect();
  performance.clearMarks();
  await app.destroy();
});

it("times trusted input as event entries, counts it, and reports the first input and paints", async () => {
  const app = render(Counter);
  await nextFrame();
  const button = app.find((element) => element.tagName === "BUTTON");
  const before = performance.eventCounts.get("click") ?? 0;
  const interactions = performance.interactionCount;
  const events: Array<PerformanceEventTiming> = [];
  new PerformanceObserver((list) => {
    events.push(...(list.getEntries() as Array<PerformanceEventTiming>));
  }).observe({
    type: "event",
    durationThreshold: 16,
  } as PerformanceObserverInit);
  app.tap(button);
  await nextFrame();
  await nextFrame();
  expect(performance.eventCounts.get("click")).toBe(before + 1);
  expect(performance.interactionCount).toBe(interactions + 1);
  const firstInput = performance.getEntriesByType("first-input");
  expect(firstInput).toHaveLength(1);
  expect(firstInput[0]?.name).toBe("pointerdown");
  expect(String(firstInput[0])).toBe("[object PerformanceEventTiming]");
  for (const entry of events) {
    expect(entry.duration % 8).toBe(0);
    expect(entry.processingStart).toBeGreaterThanOrEqual(entry.startTime);
  }
  expect(
    performance.getEntriesByType("paint").map((entry) => entry.name),
  ).toEqual(["first-paint", "first-contentful-paint"]);
  await app.destroy();
});
