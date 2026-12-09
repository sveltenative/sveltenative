import { render } from "@sveltenative/core/headless";
import { sveltenative } from "@sveltenative/core/vite";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Measured } from "#properties";
import { ahem } from "#ahem";
import { fixtures } from "#fixtures";
import { PROPERTIES, TOLERANCE } from "#properties";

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
    `measure(${JSON.stringify(PROPERTIES)})`,
  );
}

async function headlessMeasure(name: string): Promise<Array<Measured>> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  const out: Array<Measured> = [];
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
    out.push({
      tag: element.tag,
      rect: [x, y, width, height],
      rects,
      text,
      styles,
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

function elementDifferences(
  where: string,
  want: Measured,
  got: Measured,
): Array<string> {
  const out: Array<string> = [];
  if (isOff(want.rect, got.rect))
    out.push(
      `${where} rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`,
    );
  for (const key of ["rects", "text"] as const) {
    const difference = listDifference(want[key], got[key]);
    if (difference != null) out.push(`${where} ${key}: ${difference}`);
  }
  for (const property of PROPERTIES) {
    if (want.styles[property] !== got.styles[property])
      out.push(
        `${where} ${property}: chromium ${want.styles[property]}; core ${got.styles[property]}`,
      );
  }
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
    out.push(...elementDifferences(where, want, got));
  }
  return out;
}

describe("chromium oracle", () => {
  for (const name of fixtures.keys()) {
    it(name, async () => {
      const diff = differences(
        await chromiumMeasure(name),
        await headlessMeasure(name),
      );
      expect(diff).toEqual([]);
    });
  }
});
