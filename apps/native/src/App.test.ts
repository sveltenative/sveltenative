import type { HeadlessElement } from "@sveltenative/core/headless";
import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

type Rendered = ReturnType<typeof render>;

function byClass(app: Rendered, name: string): HeadlessElement {
  return app.find((element) =>
    (element.attributes.get("class") ?? "").split(" ").includes(name),
  );
}

function stubbed(): Rendered {
  return render(App, {
    modules: { Device: { model: () => "Test", battery: async () => 0.5 } },
  });
}

it("binds the native slider to the app's state both ways", async () => {
  const app = stubbed();
  const slider = app.natives.view("Slider");
  expect(slider.props).toEqual({
    value: 40,
    min: 0,
    max: 100,
    step: 1,
    label: "Volume",
  });
  app.natives.emit(slider, "change", { value: 64 });
  expect(app.text(byClass(app, "volume"))).toBe("Volume 64");
  expect(slider.props.value).toBe(64);
  await app.destroy();
});

it("resets the slider through its method", async () => {
  const app = stubbed();
  app.click(app.byText("Reset"));
  expect(app.natives.log).toContainEqual({
    name: "Slider",
    method: "reset",
    args: [],
  });
  await app.destroy();
});

it("calls the device module synchronously and asynchronously", async () => {
  const app = stubbed();
  expect(app.text(app.find((element) => element.tag === "h1"))).toBe(
    "Native code on Test",
  );
  app.click(app.byText("Tap"));
  expect(app.natives.log).toContainEqual({
    name: "Device",
    method: "haptic",
    args: ["medium"],
  });
  app.click(app.byText("Battery"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  app.settle();
  expect(app.text(byClass(app, "battery"))).toBe("Battery 50%");
  await app.destroy();
});

it("listens for ticks only while ticking", async () => {
  const app = stubbed();
  expect(app.natives.isObserved("Device", "tick")).toBe(false);
  app.click(app.byText("Tick"));
  expect(app.natives.isObserved("Device", "tick")).toBe(true);
  app.natives.emit("Device", "tick", { count: 3 });
  expect(app.text(byClass(app, "ticks"))).toBe("Ticks 3");
  app.click(app.byText("Stop"));
  expect(app.natives.isObserved("Device", "tick")).toBe(false);
  await app.destroy();
});
