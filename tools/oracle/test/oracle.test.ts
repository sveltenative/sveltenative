import type { SNElement } from "@sveltenative/core/renderer";
import { render } from "@sveltenative/core/headless";
import { sveltenative } from "@sveltenative/core/vite";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Geometry, Measured } from "#properties";
import { ahem } from "#ahem";
import { fixtures } from "#fixtures";
import { GEOMETRY_TOLERANCE, PROPERTIES, SHAPES, TOLERANCE } from "#properties";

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
  return page.evaluate(
    ([properties, shapes]) => {
      const out: Array<Measured> = [];
      const all = [...document.body.querySelectorAll("*")];
      const geometry = (
        element: Element,
        computed: CSSStyleDeclaration,
      ): Geometry | null => {
        if (
          !(element instanceof SVGGraphicsElement) ||
          !shapes.includes(element.localName) ||
          element.closest("defs, clipPath, mask, pattern, symbol, marker") !=
            null ||
          computed.display === "none" ||
          computed.vectorEffect !== "none" ||
          (computed.fill === "none" && computed.stroke === "none")
        )
          return null;
        const box = element.getBBox();
        const matrix = element.getCTM();
        if (matrix == null) return null;
        return {
          bbox: [box.x, box.y, box.width, box.height],
          ctm: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
        };
      };
      for (const element of all) {
        const { x, y, width, height } = element.getBoundingClientRect();
        const computed = getComputedStyle(element);
        const styles: Record<string, string> = {};
        for (const property of properties)
          styles[property] = computed.getPropertyValue(property);
        let target = document.elementFromPoint(x + width / 2, y + height / 2);
        while (target instanceof SVGElement && target.ownerSVGElement != null)
          target = target.ownerSVGElement;
        const hit = target == null ? -1 : all.indexOf(target);
        out.push({
          tag: element.localName,
          rect: [x, y, width, height],
          styles,
          hit,
          inSvg:
            element instanceof SVGElement && element.ownerSVGElement != null,
          geometry: geometry(element, computed),
        });
      }
      return out;
    },
    [PROPERTIES, SHAPES] as const,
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
  const ids = [...app.elements()].map((element) => element.id);
  for (const element of app.elements()) {
    const { x, y, width, height } = app.rect(element);
    const styles: Record<string, string> = {};
    for (const property of PROPERTIES)
      styles[property] = app.style(element, property) ?? "(unsupported)";
    const target = app.core.hitTest(x + width / 2, y + height / 2);
    const hit = target == null ? -1 : ids.indexOf(target);
    const owner = outerSvg(element);
    const command =
      owner == null || !SHAPES.includes(element.tag)
        ? undefined
        : app.core
            .svg(owner.id)
            ?.commands.find((item) => item.node === element.id);
    const [bx = NaN, by = NaN, bw = NaN, bh = NaN] = command?.bounds ?? [];
    const [a = NaN, b = NaN, c = NaN, d = NaN, e = NaN, f = NaN] =
      command?.transform ?? [];
    out.push({
      tag: element.tag,
      rect: [x, y, width, height],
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
  const isOff = want.rect.some(
    (value, axis) => Math.abs(value - (got.rect[axis] ?? NaN)) > TOLERANCE,
  );
  if (isOff)
    out.push(
      `rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`,
    );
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
