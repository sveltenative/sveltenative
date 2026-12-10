import { afterEach, beforeEach, expect, it } from "vitest";
import type { Headless } from "@sveltenative/core/headless";
import { document } from "#renderer";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

type Snap = Event & {
  snapTargetBlock: { className: string } | null;
  snapTargetInline: { className: string } | null;
};

const setup: { app?: Headless; box?: { remove: () => void } } = {};

beforeEach(() => {
  setup.app = render(Counter, { viewport: { width: 390, height: 844 } });
});

afterEach(async () => {
  setup.box?.remove();
  await setup.app?.destroy();
});

function scroller(css: string, items: Array<string>): HTMLElement {
  const box = document.createElement("div");
  box.innerHTML = `<div class="port" style="height: 200px; overflow-y: auto; ${css}">${items
    .map((style, index) => `<div class="i${index}" style="${style}"></div>`)
    .join("")}</div>`;
  document.body.append(box);
  setup.box = box;
  const app = setup.app;
  if (app == null) throw new Error("no app");
  app.settle();
  return app.find((element) => element.className === "port");
}

function log(element: HTMLElement): Array<string> {
  const events: Array<string> = [];
  for (const type of ["scrollsnapchanging", "scrollsnapchange"])
    element.addEventListener(type, (event) => {
      const { snapTargetBlock, snapTargetInline } = event as Snap;
      events.push(
        `${type} ${snapTargetBlock?.className ?? "-"} ${snapTargetInline?.className ?? "-"}`,
      );
    });
  return events;
}

function rows(count: number): Array<string> {
  const out: Array<string> = [];
  for (let index = 0; index < count; index++)
    out.push("height: 100px; scroll-snap-align: start;");
  return out;
}

it("settles a drag that ends without a fling on the nearest snap position", () => {
  const port = scroller("scroll-snap-type: y mandatory", rows(6));
  const events = log(port);
  setup.app?.release(port, 0, 140);
  expect(port.scrollTop).toBe(100);
  expect(events).toEqual(["scrollsnapchanging i1 -", "scrollsnapchange i1 -"]);
});

it("moves a fling forward to the snap position nearest where it would stop", () => {
  const port = scroller("scroll-snap-type: y mandatory", rows(6));
  setup.app?.release(port, 0, 10, 0, 250);
  expect(port.scrollTop).toBe(300);
  setup.app?.release(port, 0, 290, 0, -20);
  expect(port.scrollTop).toBe(200);
});

it("stops a fling at an area with scroll-snap-stop: always", () => {
  const items = rows(8);
  items[2] += "scroll-snap-stop: always";
  const port = scroller("scroll-snap-type: y mandatory", items);
  setup.app?.release(port, 0, 10, 0, 500);
  expect(port.scrollTop).toBe(200);
});

it("lets a proximity fling travel when it ends far from a snap position", () => {
  const port = scroller(
    "scroll-snap-type: y proximity",
    rows(3).map(
      (style, index) => `${style} height: ${index === 1 ? 600 : 100}px`,
    ),
  );
  setup.app?.release(port, 0, 0, 0, 230);
  expect(port.scrollTop).toBe(230);
  setup.app?.release(port, 0, 600, 0, 20);
  expect(port.scrollTop).toBe(600);
});

it("keeps the snapped area in place when the layout changes", () => {
  const port = scroller("scroll-snap-type: y mandatory", rows(6));
  setup.app?.release(port, 0, 210);
  expect(port.scrollTop).toBe(200);
  const first = port.firstElementChild as HTMLElement;
  first.style.height = "150px";
  setup.app?.settle();
  expect(port.scrollTop).toBe(250);
});

it("snaps an accessibility page scroll", () => {
  const port = scroller(
    "scroll-snap-type: y mandatory",
    rows(8).map((style) => `${style} height: 90px`),
  );
  setup.app?.act(port, "scrollDown");
  expect(port.scrollTop).toBe(180);
});
