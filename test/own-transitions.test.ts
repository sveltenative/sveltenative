import { flushSync } from "svelte";
import { raf } from "svelte/internal/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  attribute,
  byTestId,
  dispatch,
  frame,
  mountComponent,
  settle,
} from "./bridge.ts";
import OwnTransitions from "./components/features/OwnTransitions.svelte";
import { events as log } from "./components/features/transition-events.ts";

const clock = { time: 0 };
const realNow = raf.now;
let unmount: (() => void) | undefined;

async function advance(milliseconds: number): Promise<void> {
  const end = clock.time + milliseconds;
  while (clock.time < end) {
    clock.time = Math.min(clock.time + 10, end);
    frame(clock.time);
    flushSync();
    await settle();
  }
}

async function toggle(): Promise<void> {
  dispatch(byTestId("toggle"), "click");
  flushSync();
  await settle();
}

function events(): Array<string> {
  return log;
}

beforeEach(() => {
  clock.time = 0;
  log.length = 0;
  raf.now = () => clock.time;
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  raf.now = realNow;
});

it("plays a css transition function as keyframes and dispatches its events", async () => {
  unmount = mountComponent(OwnTransitions);
  flushSync();
  await settle();
  await toggle();
  await advance(20);
  const keyframes = attribute(byTestId("grow"), "keyframes") as Record<
    string,
    Array<{ value: number; duration: number; curve: string }>
  >;
  expect(new Set(Object.keys(keyframes))).toEqual(
    new Set(["opacity", "scale", "trigger"]),
  );
  expect(keyframes.opacity?.[0]).toEqual({
    value: 0,
    duration: 0,
    curve: "move",
  });
  expect(keyframes.opacity?.map(({ value }) => value)).toEqual([
    0, 0.1667, 0.3333, 0.5, 0.6667, 0.8333, 1,
  ]);
  expect(keyframes.scale?.at(-1)?.value).toBe(1);
  await advance(100);
  expect(events()).toContain("introstart");
  expect(events()).toContain("introend");
  await toggle();
  expect(byTestId("grow")).toBeDefined();
  await advance(150);
  expect(events()).toEqual(expect.arrayContaining(["outrostart", "outroend"]));
  expect(byTestId("grow")).toBeUndefined();
});

it("drives tick from the frame clock after the delay, and resolves options a transition returns as a function", async () => {
  unmount = mountComponent(OwnTransitions);
  flushSync();
  await settle();
  await toggle();
  await advance(10);
  expect(events().filter((event) => event.startsWith("in "))).toEqual([
    "in 0.0",
  ]);
  await advance(100);
  const ticks = events().filter((event) => event.startsWith("in "));
  expect(ticks.length).toBeGreaterThan(3);
  expect(ticks.at(-1)).toBe("in 1.0");
  await toggle();
  await advance(100);
  expect(events()).toEqual(expect.arrayContaining(["later out 0"]));
  expect(byTestId("count")).toBeUndefined();
});

it("reverses an intro that an outro interrupts from where it was", async () => {
  unmount = mountComponent(OwnTransitions);
  flushSync();
  await settle();
  await toggle();
  await advance(50);
  await toggle();
  await toggle();
  await advance(200);
  expect(byTestId("grow")).toBeDefined();
  expect(events().filter((event) => event === "introend").length).toBe(1);
});
