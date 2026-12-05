import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { presentations } from "@sveltenative/core/present";
import {
  byTestId,
  dispatch,
  findAll,
  mountComponent,
  reset,
  settle,
} from "./bridge.ts";
import "./components/native-elements.ts";
import Presented from "./components/Presented.svelte";
import { effects, resetState } from "./components/state.svelte.ts";

let unmount: (() => void) | undefined;

async function render(props: Record<string, unknown> = {}): Promise<void> {
  unmount = mountComponent(Presented, props);
  flushSync();
  await settle();
}

async function tap(id: string): Promise<void> {
  dispatch(byTestId(id), "click");
  flushSync();
  await settle();
}

function scrimNodes(): ReturnType<typeof findAll> {
  return findAll("div").filter((node) => node.attributes.has("background"));
}

function scrims(): Array<string> {
  return scrimNodes().map((node) => String(node.attributes.get("background")));
}

beforeEach(() => {
  reset();
  resetState();
  effects.length = 0;
});

afterEach(() => {
  for (const presentation of presentations.stack.toReversed())
    presentation.close();
  flushSync();
  unmount?.();
  unmount = undefined;
});

describe("present", () => {
  it("shows the content over a scrim, and calls onclose once it has left", async () => {
    await render();
    expect(byTestId("first")).toBeUndefined();
    await tap("open");
    expect(byTestId("first")).toBeDefined();
    expect(scrims()).toEqual(["rgb(0 0 0 / 0.4)"]);
    expect(presentations.isPresenting).toBe(true);
    const layer = byTestId("first")?.parent;
    expect(layer?.attributes.get("transition")).toEqual([
      { scale: 0.95 },
      "opacity",
    ]);
    expect(layer?.attributes.get("listens")).toContain("outroend");
    dispatch(byTestId("first close"), "click");
    flushSync();
    expect(presentations.isPresenting).toBe(false);
    expect(effects).toEqual([]);
    await settle();
    expect(byTestId("first")).toBeUndefined();
    expect(effects).toEqual(["first closed"]);
    expect(scrimNodes()).toHaveLength(0);
  });

  it("closes when the scrim is tapped, unless the presentation isn't dismissible", async () => {
    await render({ dismissible: false });
    await tap("open");
    const [scrim] = scrimNodes();
    dispatch(scrim, "tap");
    flushSync();
    await settle();
    expect(byTestId("first")).toBeDefined();
    expect(scrim?.attributes.get("aria-hidden")).toBe(true);
    await tap("first lock");
    expect(scrimNodes()[0]?.attributes.get("aria-hidden")).toBe(false);
    dispatch(scrimNodes()[0], "tap");
    flushSync();
    await settle();
    expect(byTestId("first")).toBeUndefined();
    expect(effects).toEqual(["first closed"]);
  });

  it("stacks nested presentations and closes the ones above the one that closes", async () => {
    await render();
    await tap("open");
    await tap("first nest");
    expect(byTestId("first inner")).toBeDefined();
    expect(presentations.stack.map((each) => each.id)).toHaveLength(2);
    expect(scrims()).toHaveLength(2);
    await tap("first close");
    expect(byTestId("first")).toBeUndefined();
    expect(byTestId("first inner")).toBeUndefined();
    expect(effects.toSorted((a, b) => a.localeCompare(b))).toEqual([
      "first closed",
      "first inner closed",
    ]);
    expect(presentations.stack).toEqual([]);
  });

  it("closes only the top presentation when it closes itself", async () => {
    await render();
    await tap("open");
    await tap("first nest");
    await tap("first inner close");
    expect(byTestId("first")).toBeDefined();
    expect(byTestId("first inner")).toBeUndefined();
    expect(effects).toEqual(["first inner closed"]);
  });

  it("closes through the VoiceOver escape gesture", async () => {
    await render();
    await tap("open");
    dispatch(byTestId("first")?.parent ?? undefined, "a11yescape");
    flushSync();
    await settle();
    expect(byTestId("first")).toBeUndefined();
    expect(effects).toEqual(["first closed"]);
  });

  it("calls onclose when the presenter goes away before the presentation has left", async () => {
    await render();
    await tap("open");
    const presentation = presentations.stack[0];
    unmount?.();
    unmount = undefined;
    presentation?.close();
    expect(effects).toEqual(["first closed"]);
    expect(presentation?.isOpen).toBe(false);
  });

  it("warns when two presenters are rendered", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await render();
    const second = mountComponent(Presented);
    flushSync();
    expect(
      warn.mock.calls.some(([message]) =>
        String(message).includes("More than one <Presenter>"),
      ),
    ).toBe(true);
    second();
    warn.mockRestore();
  });
});
