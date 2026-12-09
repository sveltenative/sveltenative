import { expect, it } from "vitest";
import type { SNElement } from "@sveltenative/core/renderer";
import { walk } from "@sveltenative/core/a11y";
import { render } from "@sveltenative/core/headless";
import Native from "./fixtures/native/Native.svelte";
import { Clock } from "./fixtures/native/native.ts";

type App = ReturnType<typeof render>;

function byClass(app: App, name: string): SNElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

it("creates a native view on the element with its props and node", async () => {
  const app = render(Native);
  const view = app.natives.view("Dial");
  const element = byClass(app, "dial");
  expect(view.node).toBe(element.nodeId);
  expect(view.props).toEqual({ value: 3, label: "Volume 3" });
  expect(element.attributes.get("data-sveltenative-view")).toBe("Dial");
  expect(app.rect(element)).toMatchObject({ width: 128, height: 48 });
  await app.destroy();
});

it("sends only the props that changed", async () => {
  const app = render(Native);
  app.click(byClass(app, "more"));
  expect(app.natives.log.filter((call) => call.method === "update")).toEqual([
    { name: "Dial", method: "update", args: [{ value: 4, label: "Volume 4" }] },
  ]);
  expect(app.natives.view("Dial").props.value).toBe(4);
  await app.destroy();
});

it("delivers native events to callbacks and answers synchronously", async () => {
  const app = render(Native);
  const view = app.natives.view("Dial");
  expect(app.natives.emit(view, "change", { value: 7 })).toBeNull();
  expect(app.text(byClass(app, "state"))).toBe("7|0|");
  expect(view.props).toEqual({ value: 7, label: "Volume 7" });
  expect(app.natives.emit(view, "confirm", { value: 7 })).toBe(true);
  expect(app.natives.emit(view, "confirm", { value: 2 })).toBe(false);
  await app.destroy();
});

it("destroys the native view when the element goes away", async () => {
  const app = render(Native);
  app.click(byClass(app, "hide"));
  expect(app.natives.custom.size).toBe(0);
  expect(app.natives.log.at(-1)).toEqual({
    name: "Dial",
    method: "destroy",
    args: [],
  });
  await app.destroy();
});

it("exposes the element as an embedded object to the screen reader", async () => {
  const app = render(Native);
  const embedded = [];
  for (const each of walk(app.a11y()))
    if (each.role === "EmbeddedObject") embedded.push(each);
  const [node] = embedded;
  expect(node).toMatchObject({ kind: "embedded", name: "Volume" });
  await app.destroy();
});

it("calls module functions synchronously and asynchronously", async () => {
  const app = render(Native, {
    modules: {
      Clock: {
        now: () => 42,
        zone: async (city: string) => `Europe/${city}`,
        fail: () => {
          throw new Error("no clock");
        },
      },
    },
  });
  expect(Clock.now()).toBe(42);
  expect(() => Clock.fail()).toThrow("no clock");
  app.click(byClass(app, "zone"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  app.settle();
  expect(app.text(byClass(app, "state"))).toBe("3|0|Europe/Paris");
  expect(app.natives.log).toContainEqual({
    name: "Clock",
    method: "zone",
    args: ["Paris"],
  });
  await app.destroy();
});

it("records calls to a module without a stub", async () => {
  const app = render(Native);
  expect(Clock.now()).toBeUndefined();
  expect(app.natives.log).toEqual([
    expect.objectContaining({ name: "Dial", method: "create" }),
    { name: "Clock", method: "now", args: [] },
  ]);
  await app.destroy();
});

it("observes module events only while something listens", async () => {
  const app = render(Native);
  expect(app.natives.isObserved("Clock", "tick")).toBe(false);
  app.click(byClass(app, "listen"));
  expect(app.natives.isObserved("Clock", "tick")).toBe(true);
  app.natives.emit("Clock", "tick", { count: 5 });
  expect(app.text(byClass(app, "state"))).toBe("3|5|");
  app.click(byClass(app, "listen"));
  expect(app.natives.isObserved("Clock", "tick")).toBe(false);
  await app.destroy();
});
