import { render } from "@sveltenative/core/headless";
import { afterAll, describe, expect, it } from "vitest";
import { fixtures } from "#fixtures";
import { startOracle, VIEWPORT } from "./harness.ts";

const FIXTURE = "ScrollSnap";

const oracle = await startOracle("snap");
const { page } = oracle;

afterAll(async () => {
  await oracle.close();
});

type Step =
  | { to: [number | null, number | null] }
  | { top: number }
  | { left: number }
  | { by: [number, number] }
  | { into: true }
  | { grow: true };

type Snapped = {
  positions: Array<[number, number]>;
  events: Array<Array<string>>;
};

type Scroller = {
  scrollTop: number;
  scrollLeft: number;
  scrollTo: (options: { left?: number; top?: number }) => void;
  scrollBy: (x: number, y: number) => void;
  setAttribute: (name: string, value: string) => void;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
};

function listen(scrollers: Array<Scroller>): Array<Array<string>> {
  return scrollers.map((scroller) => {
    const log: Array<string> = [];
    for (const type of ["scrollsnapchanging", "scrollsnapchange"])
      scroller.addEventListener(type, (event) => {
        const snap = event as Event & {
          snapTargetBlock: unknown;
          snapTargetInline: unknown;
        };
        const names: Array<string> = [type];
        for (const target of [snap.snapTargetBlock, snap.snapTargetInline])
          names.push(
            (target as { dataset?: Record<string, string> } | null)?.dataset
              ?.name ?? "-",
          );
        log.push(names.join(" "));
      });
    return log;
  });
}

function step(
  scrollers: Array<Scroller>,
  targets: Array<{ scrollIntoView: () => void }>,
  action: Step,
): void {
  if ("into" in action) {
    for (const target of targets) target.scrollIntoView();
    return;
  }
  for (const scroller of scrollers) {
    if ("to" in action) {
      const [left, top] = action.to;
      if (left == null) scroller.scrollTo({ top: top ?? 0 });
      else if (top == null) scroller.scrollTo({ left });
      else scroller.scrollTo({ left, top });
    } else if ("top" in action) scroller.scrollTop = action.top;
    else if ("left" in action) scroller.scrollLeft = action.left;
    else if ("by" in action) scroller.scrollBy(...action.by);
    else scroller.setAttribute("data-grow", "");
  }
}

async function chromium(steps: Array<Step>): Promise<Snapped> {
  await oracle.open(FIXTURE);
  await page.evaluate(`(async () => {
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await frames();
    globalThis.__snapLogs = (${listen.toString()})([...document.querySelectorAll("[data-scroll]")]);
  })()`);
  for (const action of steps)
    await page.evaluate(`(async () => {
      (${step.toString()})([...document.querySelectorAll("[data-scroll]")], [...document.querySelectorAll("[data-target]")], ${JSON.stringify(action)});
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await new Promise((resolve) => setTimeout(resolve, 50));
    })()`);
  return page.evaluate(`(() => ({
    positions: [...document.querySelectorAll("[data-scroll]")].map((element) => [element.scrollLeft, element.scrollTop]),
    events: globalThis.__snapLogs,
  }))()`);
}

async function headless(steps: Array<Step>): Promise<Snapped> {
  const component = fixtures.get(FIXTURE);
  if (component == null) throw new Error(`unknown fixture ${FIXTURE}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  const all = [...app.elements()];
  const scrollers = all.filter((element) =>
    Object.hasOwn(element.dataset, "scroll"),
  );
  const targets = all.filter((element) =>
    Object.hasOwn(element.dataset, "target"),
  );
  const events = listen(scrollers);
  for (const action of steps) {
    step(scrollers, targets, action);
    app.settle();
  }
  const out: Snapped = {
    positions: scrollers.map((element) => [
      element.scrollLeft,
      element.scrollTop,
    ]),
    events,
  };
  await app.destroy();
  return out;
}

const CASES: Array<[string, Array<Step>]> = [
  ["at rest", []],
  ["scrollTo", [{ to: [100, 100] }]],
  ["scrollTo past the end", [{ to: [5000, 5000] }]],
  ["scrollTo on one axis", [{ to: [null, 95] }]],
  ["scrollTop", [{ top: 110 }]],
  ["scrollLeft", [{ left: 110 }]],
  ["scrollLeft negative", [{ left: -110 }]],
  ["scrollBy", [{ by: [20, 20] }]],
  ["scrollBy backward", [{ to: [200, 200] }, { by: [-20, -20] }]],
  ["scrollBy one pixel", [{ by: [1, 1] }]],
  ["scrollBy past a stop", [{ by: [100, 100] }]],
  ["scrollIntoView", [{ into: true }]],
  ["scrollIntoView then back", [{ into: true }, { to: [0, 0] }]],
  ["layout change", [{ to: [100, 100] }, { grow: true }]],
];

describe("scroll snap", () => {
  for (const [name, steps] of CASES)
    it(`${name} matches Chromium`, async () => {
      expect(await headless(steps)).toEqual(await chromium(steps));
    });
});
