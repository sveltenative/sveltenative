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
  return page.evaluate((properties) => {
    const out: Array<Measured> = [];
    for (const element of document.body.querySelectorAll("*")) {
      const { x, y, width, height } = element.getBoundingClientRect();
      const computed = getComputedStyle(element);
      const styles: Record<string, string> = {};
      for (const property of properties)
        styles[property] = computed.getPropertyValue(property);
      out.push({ tag: element.localName, rect: [x, y, width, height], styles });
    }
    return out;
  }, PROPERTIES);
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
    out.push({ tag: element.tag, rect: [x, y, width, height], styles });
  }
  await app.destroy();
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
    const isOff = want.rect.some(
      (value, axis) => Math.abs(value - (got.rect[axis] ?? NaN)) > TOLERANCE,
    );
    if (isOff)
      out.push(
        `${where} rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`,
      );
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
