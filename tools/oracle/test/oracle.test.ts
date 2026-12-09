import type { SNElement } from "@sveltenative/core/renderer";
import { render } from "@sveltenative/core/headless";
import { document as nativeDocument } from "@sveltenative/core/renderer";
import { sveltenative } from "@sveltenative/core/vite";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Geometry, Measured } from "#properties";
import { ahem } from "#ahem";
import { fixtures } from "#fixtures";
import {
  GEOMETRY_TOLERANCE,
  PROPERTIES,
  SEEK_FIXTURES,
  SEEK_PROPERTIES,
  SEEK_TIMES,
  SHAPES,
  TOLERANCE,
} from "#properties";
import { seekDifferences } from "#seek";

const VIEWPORT = { width: 390, height: 844 };
const server = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "error",
  mode: "development",
  plugins: sveltenative(),
  server: {
    port: 0,
    fs: { allow: [new URL("../../..", import.meta.url).pathname] },
  },
});
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
});
const font = Buffer.from(ahem());
await page.route("**/ahem.ttf", async (route) =>
  route.fulfill({ body: font, contentType: "font/ttf" }),
);
await page.addInitScript(() => {
  Object.defineProperty(globalThis, "fetch", {
    value: async () => new Promise<Response>(() => {}),
  });
});
vi.stubGlobal("fetch", async () => new Promise<Response>(() => {}));

afterAll(async () => {
  await browser.close();
  await server.close();
});

async function chromiumMeasure(name: string): Promise<Array<Measured>> {
  const base = server.resolvedUrls?.local[0] ?? "";
  await page.goto(`${base}?fixture=${encodeURIComponent(name)}`);
  await page.waitForSelector("body[data-ready]");
  return page.evaluate<Array<Measured>>(
    `measure(${JSON.stringify(PROPERTIES)}, ${JSON.stringify(SHAPES)})`,
  );
}

function outerSvg(element: SNElement): SNElement | null {
  let found: SNElement | null = null;
  let current = element.parent;
  while (current?.kind === "element") {
    if (current.tag === "svg") found = current;
    current = current.parent;
  }
  return found;
}

async function headlessMeasure(name: string): Promise<Array<Measured>> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  const out: Array<Measured> = [];
  const ids = [...app.elements()].map((element) => element.nodeId);
  for (const element of app.elements()) {
    const { x, y, width, height } = app.rect(element);
    const styles: Record<string, string> = {};
    for (const property of PROPERTIES)
      styles[property] = app.style(element, property) ?? "(unsupported)";
    const text: Array<[number, number, number, number]> = [];
    for (const rect of app.textRects(element)) {
      if (rect.width > 0) text.push([rect.x, rect.y, rect.width, rect.height]);
    }
    const rects = Array.from(
      app.rects(element),
      (rect): [number, number, number, number] => [
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      ],
    );
    const target = app.core.hitTest(x + width / 2, y + height / 2);
    const hit = target == null ? -1 : ids.indexOf(target);
    const owner = outerSvg(element);
    const command =
      owner == null || !SHAPES.includes(element.tag)
        ? undefined
        : app.core
            .svg(owner.nodeId)
            ?.commands.find((item) => item.node === element.nodeId);
    const [bx = NaN, by = NaN, bw = NaN, bh = NaN] = command?.bounds ?? [];
    const [a = NaN, b = NaN, c = NaN, d = NaN, e = NaN, f = NaN] =
      command?.transform ?? [];
    out.push({
      tag: element.tag,
      rect: [x, y, width, height],
      rects,
      text,
      styles,
      hit,
      inSvg: owner != null,
      geometry:
        command == null
          ? null
          : { bbox: [bx, by, bw, bh], ctm: [a, b, c, d, e, f] },
    });
  }
  await app.destroy();
  return out;
}

function isOff(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
  return a.some((value, axis) => {
    const other = b[axis];
    return other == null || Math.abs(value - other) > TOLERANCE;
  });
}

function listDifference(
  wanted: ReadonlyArray<ReadonlyArray<number>>,
  found: ReadonlyArray<ReadonlyArray<number>>,
): string | null {
  const isListOff =
    wanted.length !== found.length ||
    wanted.some((rect, index) => isOff(rect, found[index] ?? []));
  if (!isListOff) return null;
  const list = (rects: ReadonlyArray<ReadonlyArray<number>>): string =>
    rects.map((rect) => rect.join(", ")).join(" | ");
  return `chromium ${list(wanted)}; core ${list(found)}`;
}

function geometryValues(geometry: Geometry): Array<number> {
  return [...geometry.bbox, ...geometry.ctm];
}

function geometryDifference(want: Measured, got: Measured): string | null {
  if (want.geometry == null) return null;
  const expected = geometryValues(want.geometry);
  const actual = got.geometry == null ? null : geometryValues(got.geometry);
  const isWrong =
    actual == null ||
    actual.some((value, index) => {
      const off = Math.abs(value - (expected[index] ?? NaN));
      return Number.isNaN(off) || off > GEOMETRY_TOLERANCE;
    });
  if (!isWrong) return null;
  return `geometry: chromium ${expected.join(", ")}; core ${actual?.join(", ") ?? "none"}`;
}

function boxDifferences(want: Measured, got: Measured): Array<string> {
  if (want.inSvg !== got.inSvg)
    return [`chromium inSvg ${want.inSvg}; core ${got.inSvg}`];
  if (want.inSvg) {
    const geometry = geometryDifference(want, got);
    return geometry == null ? [] : [geometry];
  }
  const out: Array<string> = [];
  if (isOff(want.rect, got.rect))
    out.push(
      `rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`,
    );
  for (const key of ["rects", "text"] as const) {
    const difference = listDifference(want[key], got[key]);
    if (difference != null) out.push(`${key}: ${difference}`);
  }
  if (want.hit !== got.hit)
    out.push(`hit at center: chromium #${want.hit}; core #${got.hit}`);
  return out;
}

function differences(
  expected: Array<Measured>,
  actual: Array<Measured>,
): Array<string> {
  const out: Array<string> = [];
  if (expected.length !== actual.length)
    out.push(
      `element count: chromium ${expected.length}, core ${actual.length}`,
    );
  for (const [index, want] of expected.entries()) {
    const got = actual[index];
    if (got == null) break;
    const where = `#${index} <${want.tag}>`;
    if (got.tag !== want.tag) {
      out.push(`${where}: core has <${got.tag}>`);
      break;
    }
    for (const difference of boxDifferences(want, got))
      out.push(`${where} ${difference}`);
    for (const property of PROPERTIES) {
      if (want.styles[property] !== got.styles[property]) {
        out.push(
          `${where} ${property}: chromium ${want.styles[property]}; core ${got.styles[property]}`,
        );
      }
    }
  }
  return out;
}

type Seeked = Array<Record<string, string>>;

async function chromiumSeek(name: string, time: number): Promise<Seeked> {
  const base = server.resolvedUrls?.local[0] ?? "";
  await page.goto(`${base}?fixture=${encodeURIComponent(name)}`);
  await page.waitForSelector("body[data-ready]");
  return page.evaluate<Seeked>(`(() => {
    for (const element of document.querySelectorAll("[data-seek]")) element.classList.add("on");
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = ${time};
    }
    return [...document.body.querySelectorAll("*")].map((element) => {
      const computed = getComputedStyle(element);
      return Object.fromEntries(${JSON.stringify(SEEK_PROPERTIES)}.map((name) => [name, computed.getPropertyValue(name)]));
    });
  })()`);
}

async function headlessSeek(name: string, time: number): Promise<Seeked> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  for (const element of app.elements())
    if (element.attributes.has("data-seek")) element.classList.add("on");
  for (const animation of nativeDocument.getAnimations() as Array<Animation>) {
    animation.pause();
    animation.currentTime = time;
  }
  app.settle();
  const out: Seeked = [];
  for (const element of app.elements()) {
    const styles: Record<string, string> = {};
    for (const property of SEEK_PROPERTIES)
      styles[property] = app.style(element, property) ?? "(unsupported)";
    out.push(styles);
  }
  await app.destroy();
  return out;
}

describe("seeked animations", () => {
  for (const name of SEEK_FIXTURES) {
    for (const time of SEEK_TIMES) {
      it(`${name} at ${time}ms`, async () => {
        const diff = seekDifferences(
          await chromiumSeek(name, time),
          await headlessSeek(name, time),
        );
        expect(diff).toEqual([]);
      });
    }
  }
});

describe("chromium oracle", () => {
  for (const name of fixtures.keys()) {
    if (SEEK_FIXTURES.includes(name)) continue;
    it(name, async () => {
      const diff = differences(
        await chromiumMeasure(name),
        await headlessMeasure(name),
      );
      expect(diff).toEqual([]);
    });
  }
});
