import { render } from "@sveltenative/core/headless";
import { expect, it } from "vitest";
import App from "./App.svelte";

type Rendered = ReturnType<typeof render>;

function byClass(app: Rendered, name: string): HTMLElement {
  return app.find((element) =>
    (element.getAttribute("class") ?? "").split(" ").includes(name),
  );
}

const counts = { taps: 0, producing: 0 };

async function* count(): AsyncGenerator<number> {
  counts.producing += 1;
  try {
    for (let value = 1; ; value += 1) yield value;
  } finally {
    counts.producing -= 1;
  }
}

function stubbed(): Rendered {
  counts.taps = 0;
  return render(App, {
    modules: {
      Device: {
        model: () => "Test",
        battery: async () => 0.5,
        haptic: () => {
          counts.taps += 1;
        },
        taps: () => counts.taps,
        count,
        producers: () => counts.producing,
        wait: async () => new Promise(() => {}),
        steps: async (total: number, step: (index: number) => number) => {
          let sum = 0;
          for (let index = 1; index <= total; index += 1) sum += step(index);
          return sum;
        },
      },
    },
  });
}

async function settled(app: Rendered, ms = 0): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  app.settle();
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
  app.tap(app.byText("Reset"));
  expect(app.natives.log).toContainEqual({
    name: "Slider",
    method: "reset",
    args: [],
  });
  await app.destroy();
});

it("calls the device module synchronously and asynchronously", async () => {
  const app = stubbed();
  expect(app.text(app.find((element) => element.localName === "h1"))).toBe(
    "Native code on Test",
  );
  app.tap(app.byText("Tap"));
  expect(app.natives.log).toContainEqual({
    name: "Device",
    method: "haptic",
    args: ["medium"],
  });
  app.tap(app.byText("Battery"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  app.settle();
  expect(app.text(byClass(app, "battery"))).toBe("Battery 50%");
  await app.destroy();
});

it("listens for ticks only while ticking", async () => {
  const app = stubbed();
  expect(app.natives.isObserved("Device", "tick")).toBe(false);
  app.tap(app.byText("Tick"));
  expect(app.natives.isObserved("Device", "tick")).toBe(true);
  app.natives.emit("Device", "tick", { count: 3 });
  expect(app.text(byClass(app, "ticks"))).toBe("Ticks 3");
  app.tap(app.byText("Stop"));
  expect(app.natives.isObserved("Device", "tick")).toBe(false);
  await app.destroy();
});

it("observes taps only while the template reads them", async () => {
  const app = stubbed();
  expect(app.natives.isObserved("Device", "taps")).toBe(true);
  expect(app.text(byClass(app, "taps"))).toBe("Taps 0");
  app.tap(app.byText("Tap"));
  app.natives.emit("Device", "taps");
  expect(app.text(byClass(app, "taps"))).toBe("Taps 1");
  await app.destroy();
  expect(app.natives.isObserved("Device", "taps")).toBe(false);
});

it("cancels the producer when the reader cancels", async () => {
  const app = stubbed();
  app.tap(app.byText("Count"));
  await settled(app, 400);
  expect(app.text(byClass(app, "counted"))).toBe(
    "Counted 3 read, producers 1 then 0",
  );
  await app.destroy();
});

it("rejects a wait with AbortError when aborted", async () => {
  const app = stubbed();
  app.tap(app.byText("Wait"));
  await settled(app);
  expect(app.text(byClass(app, "waited"))).toBe("Waited waiting");
  app.tap(app.byText("Abort"));
  await settled(app);
  expect(app.text(byClass(app, "waited"))).toBe("Waited AbortError");
  await app.destroy();
});

it("passes a callback that native code calls", async () => {
  const app = stubbed();
  app.tap(app.byText("Steps"));
  await settled(app);
  expect(app.text(byClass(app, "stepped"))).toBe("Steps 100");
  await app.destroy();
});
