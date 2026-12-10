import { installWindow, render } from "@sveltenative/core/headless";
import { afterAll, describe, expect, it } from "vitest";
import { fixtures } from "#fixtures";
import { startOracle, VIEWPORT } from "./harness.ts";

installWindow();

const oracle = await startOracle("svg-dom");

afterAll(async () => {
  await oracle.close();
});

type Tools = {
  round: (value: number) => number;
  attempt: (run: () => unknown) => unknown;
  call: (target: object, name: string, args: Array<unknown>) => unknown;
};

type Probe = (document: Document, tools: Tools) => unknown;

function tools(): Tools {
  return {
    round: (value) => Math.round(value * 10) / 10 + 0,
    attempt: (run) => {
      try {
        return run();
      } catch (error) {
        const { name, message } = error as DOMException;
        return `${name}: ${message}`;
      }
    },
    call: (target, name, args) => {
      const method = Reflect.get(target, name) as (
        ...values: Array<unknown>
      ) => unknown;
      return method.apply(target, args);
    },
  };
}

function textContent(
  document: Document,
  { round, attempt, call }: Tools,
): unknown {
  const out: Array<unknown> = [];
  for (const element of document.querySelectorAll<SVGTextContentElement>(
    "text, tspan, textPath",
  )) {
    const count = element.getNumberOfChars();
    const chars: Array<unknown> = [];
    for (let index = 0; index < count; index += 1) {
      const start = element.getStartPositionOfChar(index);
      const end = element.getEndPositionOfChar(index);
      const extent = element.getExtentOfChar(index);
      chars.push(
        [
          start.x,
          start.y,
          end.x,
          end.y,
          extent.x,
          extent.y,
          extent.width,
          extent.height,
          element.getRotationOfChar(index),
        ].map((value) => round(value)),
      );
    }
    out.push({
      count,
      length: round(element.getComputedTextLength()),
      sub: count > 1 ? round(element.getSubStringLength(1, count - 1)) : null,
      chars,
      past: [
        attempt(() => element.getStartPositionOfChar(count)),
        attempt(() => element.getEndPositionOfChar(-1)),
        attempt(() => element.getExtentOfChar(count + 2)),
        attempt(() => element.getRotationOfChar(count)),
        attempt(() => element.getSubStringLength(count, 1)),
        attempt(() => element.getSubStringLength(count + 1, 1)),
        attempt(() => round(element.getSubStringLength(0, 1000))),
        attempt(() => round(element.getSubStringLength(1, -1))),
        attempt(() => call(element, "getSubStringLength", [0])),
        attempt(() => call(element, "getCharNumAtPosition", [])),
        attempt(() => element.getCharNumAtPosition({ x: 1e9 })),
      ],
    });
  }
  return out;
}

function charHits(document: Document): unknown {
  const out: Array<unknown> = [];
  const svg = document.querySelector("svg");
  if (svg == null) return out;
  const box = svg.getBoundingClientRect();
  for (const element of document.querySelectorAll<SVGTextContentElement>(
    "text, tspan, textPath",
  )) {
    const row: Array<number> = [];
    for (let y = 0; y < box.height; y += 7)
      for (let x = 0; x < box.width; x += 7) {
        const point = new DOMPoint(x, y);
        const at = element.getCharNumAtPosition(point);
        if (at >= 0) row.push(x, y, at);
      }
    out.push(row);
  }
  return out;
}

const FIXTURES: Record<string, Record<string, Probe>> = {
  SvgTextHits: { textContent, charHits },
  SvgTextChars: { textContent, charHits },
  SvgTextOrientation: { textContent, charHits },
};

async function chromium(fixture: string, probe: Probe): Promise<unknown> {
  await oracle.open(fixture);
  return oracle.page.evaluate(
    `(${probe.toString()})(document, (${tools.toString()})())`,
  );
}

async function headless(fixture: string, probe: Probe): Promise<unknown> {
  const component = fixtures.get(fixture);
  if (component == null) throw new Error(`unknown fixture ${fixture}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  const result = probe(document, tools());
  await app.destroy();
  return result;
}

for (const [fixture, probes] of Object.entries(FIXTURES))
  describe(`${fixture} text content methods match Chromium`, () => {
    for (const [name, probe] of Object.entries(probes))
      it(name, async () => {
        const theirs = await chromium(fixture, probe);
        const ours = await headless(fixture, probe);
        expect(ours).toEqual(theirs);
      });
  });
