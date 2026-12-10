import type { SNElement } from "@sveltenative/core/internal/renderer";
import { render } from "@sveltenative/core/headless";
import { document as nativeDocument } from "@sveltenative/core/internal/renderer";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Geometry, Measured } from "#properties";
import { supportedProperties } from "#css-probe";
import { fixtures } from "#fixtures";
import {
  GEOMETRY_TOLERANCE,
  HIT_AREA,
  HIT_STEP,
  isNearStyle,
  isSameStyle,
  PAINT_FIXTURES,
  PROPERTIES,
  PSEUDO_PROPERTIES,
  PSEUDOS,
  SCROLL_FIXTURES,
  SCROLL_OFFSETS,
  SEEK_FIXTURES,
  SEEK_PROPERTIES,
  SEEK_TIMES,
  SHAPES,
  SKIPPED,
  TEXT_DERIVED,
  TEXT_GEOMETRY_TOLERANCE,
  TOLERANCE,
} from "#properties";
import { seekDifferences } from "#seek";
import { startOracle, VIEWPORT } from "./harness.ts";

const compared = new Set([...PROPERTIES, ...supportedProperties().keys()]);
for (const forced of ["font", "font-family"]) compared.delete(forced);
const COMPARED = [...compared];

const oracle = await startOracle("oracle");
const { page } = oracle;
const cdp = await page.context().newCDPSession(page);

type Pseudo = {
  where: string;
  rect: Array<number>;
  styles: Record<string, string>;
};
type DomNode = {
  nodeId: number;
  nodeType: number;
  nodeName: string;
  pseudoType?: string;
  children?: Array<DomNode>;
  pseudoElements?: Array<DomNode>;
};

function elementsUnder(node: DomNode, out: Array<DomNode>): void {
  const children = node.children ?? [];
  for (const child of children) {
    if (child.nodeType !== 1) continue;
    out.push(child);
    elementsUnder(child, out);
  }
}

function bodyOf(node: DomNode): DomNode | null {
  if (node.nodeName === "BODY") return node;
  const children = node.children ?? [];
  for (const child of children) {
    const found = bodyOf(child);
    if (found != null) return found;
  }
  return null;
}

function bounds(quads: Array<Array<number>>): Array<number> | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const quad of quads) {
    for (const [index, value] of quad.entries()) {
      if (index % 2 === 0) {
        left = Math.min(left, value);
        right = Math.max(right, value);
      } else {
        top = Math.min(top, value);
        bottom = Math.max(bottom, value);
      }
    }
  }
  return left === Infinity ? null : [left, top, right - left, bottom - top];
}

async function quadsOf(nodeId: number): Promise<Array<Array<number>>> {
  try {
    const { quads } = await cdp.send("DOM.getContentQuads", { nodeId });
    return quads;
  } catch {
    return [];
  }
}

async function chromiumPseudos(): Promise<Array<Pseudo>> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: DomNode };
  const body = bodyOf(root);
  const elements: Array<DomNode> = [];
  if (body != null) elementsUnder(body, elements);
  const out: Array<Pseudo> = [];
  for (const [index, element] of elements.entries()) {
    const pseudos = element.pseudoElements ?? [];
    for (const kind of PSEUDOS) {
      const pseudo = pseudos.find((node) => node.pseudoType === kind);
      if (pseudo == null) continue;
      const rect = bounds(await quadsOf(pseudo.nodeId));
      if (rect == null) continue;
      const styles = await page.evaluate(
        ([at, type, properties]) => {
          const target = document.body.querySelectorAll("*")[at];
          if (target == null) return {};
          const computed = getComputedStyle(target, `::${type}`);
          return Object.fromEntries(
            properties.map((name) => [name, computed.getPropertyValue(name)]),
          );
        },
        [index, kind, PSEUDO_PROPERTIES] as const,
      );
      out.push({ where: `#${index} ::${kind}`, rect, styles });
    }
  }
  return out;
}

afterAll(async () => {
  await oracle.close();
});

type Measurement = { boxes: Array<Measured>; pseudos: Array<Pseudo> };

async function chromiumMeasure(name: string): Promise<Measurement> {
  await oracle.open(name);
  const boxes = await page.evaluate<Array<Measured>>(
    `measure(${JSON.stringify(COMPARED)}, ${JSON.stringify(SHAPES)})`,
  );
  return { boxes, pseudos: await chromiumPseudos() };
}

function isWithin(
  node: number | null | undefined,
  element: SNElement,
): boolean {
  if (node === element.nodeId) return true;
  for (let child = element.first; child != null; child = child.next)
    if (child.kind === "element" && isWithin(node, child)) return true;
  return false;
}

function union(
  commands: ReadonlyArray<{ bounds?: Array<number> | null }>,
): Array<number> {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { bounds } of commands) {
    const [x = NaN, y = NaN, width = NaN, height = NaN] = bounds ?? [];
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + width);
    y1 = Math.max(y1, y + height);
  }
  return commands.length === 0 ? [] : [x0, y0, x1 - x0, y1 - y0];
}

function outerSvg(element: SNElement): SNElement | null {
  let found: SNElement | null = null;
  let current = element.parent;
  while (current?.kind === "element" && current.tag !== "foreignObject") {
    if (current.tag === "svg") found = current;
    current = current.parent;
  }
  return found;
}

function headlessPseudos(
  app: ReturnType<typeof render>,
  element: SNElement,
  index: number,
): Array<Pseudo> {
  const out: Array<Pseudo> = [];
  for (const kind of PSEUDOS) {
    const id = app.pseudo(element, `::${kind}`);
    const rect = id == null ? null : app.core.rect(id);
    if (id == null || rect == null) continue;
    const styles: Record<string, string> = {};
    for (const property of PSEUDO_PROPERTIES)
      styles[property] = app.core.computed(id, property) ?? "(unsupported)";
    out.push({ where: `#${index} ::${kind}`, rect, styles });
  }
  return out;
}

async function headlessMeasure(name: string): Promise<Measurement> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  vi.stubGlobal("location", new URL(page.url()));
  const app = render(component, { viewport: VIEWPORT });
  vi.unstubAllGlobals();
  const out: Array<Measured> = [];
  const pseudos: Array<Pseudo> = [];
  const ids = [...app.elements()].map((element) => element.nodeId);
  for (const [index, element] of [...app.elements()].entries()) {
    pseudos.push(...headlessPseudos(app, element, index));
    const { x, y, width, height } = app.rect(element);
    const styles: Record<string, string> = {};
    for (const property of COMPARED)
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
    const commands =
      owner == null || !SHAPES.includes(element.tag)
        ? []
        : (app.core
            .svg(owner.nodeId)
            ?.commands.filter((item) =>
              element.tag === "text" || element.tag === "tspan"
                ? item.kind === "text" && isWithin(item.node, element)
                : item.node === element.nodeId,
            ) ?? []);
    const command = commands[0];
    const [bx = NaN, by = NaN, bw = NaN, bh = NaN] = union(commands);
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
  return { boxes: out, pseudos };
}

function isOff(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  tolerance = TOLERANCE,
): boolean {
  return a.some((value, axis) => {
    const other = b[axis];
    return other == null || Math.abs(value - other) > tolerance;
  });
}

function geometryTolerance(tag: string): number {
  return tag === "text" || tag === "tspan"
    ? TEXT_GEOMETRY_TOLERANCE
    : GEOMETRY_TOLERANCE;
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
      return Number.isNaN(off) || off > geometryTolerance(want.tag);
    });
  if (!isWrong) return null;
  return `geometry: chromium ${expected.join(", ")}; core ${actual?.join(", ") ?? "none"}`;
}

function boxDifferences(want: Measured, got: Measured): Array<string> {
  if (want.inSvg !== got.inSvg)
    return [`chromium inSvg ${want.inSvg}; core ${got.inSvg}`];
  if (want.inSvg) {
    const geometry = geometryDifference(want, got);
    const rect =
      SHAPES.includes(want.tag) &&
      isOff(
        want.rect,
        got.rect,
        Math.max(TOLERANCE, 2 * geometryTolerance(want.tag)),
      )
        ? `rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`
        : null;
    return [geometry, rect].filter((difference) => difference != null);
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

function styleDifferences(want: Measured, got: Measured): Array<string> {
  const skipped = SKIPPED[want.tag] ?? [];
  const isText = want.tag === "text";
  return COMPARED.filter(
    (property) =>
      !skipped.includes(property) &&
      !(isText && TEXT_DERIVED.includes(property)
        ? isNearStyle(
            want.styles[property],
            got.styles[property],
            TEXT_GEOMETRY_TOLERANCE,
          )
        : isSameStyle(want.styles[property], got.styles[property])),
  ).map(
    (property) =>
      `${property}: chromium ${want.styles[property]}; core ${got.styles[property]}`,
  );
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
    for (const difference of [
      ...boxDifferences(want, got),
      ...styleDifferences(want, got),
    ])
      out.push(`${where} ${difference}`);
  }
  return out;
}

function pseudoDifferences(
  expected: Array<Pseudo>,
  actual: Array<Pseudo>,
): Array<string> {
  const out: Array<string> = [];
  const found = new Map(actual.map((pseudo) => [pseudo.where, pseudo]));
  for (const want of expected) {
    const got = found.get(want.where);
    found.delete(want.where);
    if (got == null) {
      out.push(`${want.where}: missing in core`);
      continue;
    }
    if (isOff(want.rect, got.rect))
      out.push(
        `${want.where} rect: chromium ${want.rect.join(", ")}; core ${got.rect.join(", ")}`,
      );
    for (const property of PSEUDO_PROPERTIES) {
      if (!isSameStyle(want.styles[property], got.styles[property]))
        out.push(
          `${want.where} ${property}: chromium ${want.styles[property]}; core ${got.styles[property]}`,
        );
    }
  }
  for (const where of found.keys()) out.push(`${where}: missing in chromium`);
  return out;
}

type Seeked = Array<Record<string, string>>;

async function chromiumSeek(name: string, time: number): Promise<Seeked> {
  await oracle.open(name);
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

async function chromiumScroll(name: string, offset: number): Promise<Seeked> {
  await oracle.open(name);
  return page.evaluate<Seeked>(`(async () => {
    for (const element of document.querySelectorAll("[data-scroll]")) element.scrollTop = ${offset};
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [...document.body.querySelectorAll("*")].map((element) => {
      const computed = getComputedStyle(element);
      return Object.fromEntries(${JSON.stringify(SEEK_PROPERTIES)}.map((name) => [name, computed.getPropertyValue(name)]));
    });
  })()`);
}

async function headlessScroll(name: string, offset: number): Promise<Seeked> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  for (const element of app.elements())
    if (element.attributes.has("data-scroll")) element.scrollTop = offset;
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

describe("scroll-driven animations", () => {
  for (const name of SCROLL_FIXTURES) {
    for (const offset of SCROLL_OFFSETS) {
      it(`${name} at ${offset}px`, async () => {
        const diff = seekDifferences(
          await chromiumScroll(name, offset),
          await headlessScroll(name, offset),
        );
        expect(diff).toEqual([]);
      });
    }
  }
});

describe("chromium oracle", () => {
  for (const name of fixtures.keys()) {
    if (
      name.startsWith("a11y:") ||
      SEEK_FIXTURES.includes(name) ||
      SCROLL_FIXTURES.includes(name)
    )
      continue;
    it(name, async () => {
      const expected = await chromiumMeasure(name);
      const actual = await headlessMeasure(name);
      expect([
        ...differences(expected.boxes, actual.boxes),
        ...pseudoDifferences(expected.pseudos, actual.pseudos),
      ]).toEqual([]);
    });
  }
});

type Painted = { layers: Array<number>; hits: Array<Array<number>> };

const PIXEL = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

type Snapshot = {
  strings: Array<string>;
  documents: Array<{
    nodes: { attributes: Array<Array<number>> };
    layout: { nodeIndex: Array<number>; paintOrders: Array<number> };
  }>;
};

function ranks(values: Array<number>): Array<number> {
  const order = [...new Set(values)].toSorted((a, b) => a - b);
  return values.map((value) => order.indexOf(value));
}

function gridPoints(): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let y = 2; y < HIT_AREA.height; y += HIT_STEP)
    for (let x = 2; x < HIT_AREA.width; x += HIT_STEP) out.push([x, y]);
  return out;
}

async function chromiumPaint(name: string): Promise<Painted> {
  await oracle.open(name);
  const hits = await page.evaluate((points) => {
    const all = [
      ...document.body.querySelectorAll<HTMLElement | SVGElement>("*"),
    ];
    for (const [index, element] of all.entries())
      element.dataset.paint = String(index);
    const positions = new Map<Element, number>(
      all.map((element, index) => [element, index]),
    );
    return points.map(([x, y]) => {
      const target = document.elementFromPoint(x, y);
      return [target == null ? -1 : (positions.get(target) ?? -1)];
    });
  }, gridPoints());
  const snapshot = (await cdp.send("DOMSnapshot.captureSnapshot", {
    computedStyles: [],
    includePaintOrder: true,
  })) as Snapshot;
  const [captured] = snapshot.documents;
  const layers: Array<number> = [];
  const indices = captured?.layout.nodeIndex ?? [];
  for (const [at, node] of indices.entries()) {
    const attributes = captured?.nodes.attributes[node] ?? [];
    for (let index = 0; index < attributes.length; index += 2) {
      if (snapshot.strings[attributes[index] ?? -1] !== "data-paint") continue;
      const element = Number(snapshot.strings[attributes[index + 1] ?? -1]);
      layers[element] ??= captured?.layout.paintOrders[at] ?? -1;
    }
  }
  return { layers: ranks(layers), hits };
}

async function headlessPaint(name: string): Promise<Painted> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  const ids = [...app.elements()].map((element) => element.nodeId);
  const pairs = app.core.paintLayers();
  const byId = new Map<number, number>();
  for (let index = 0; index < pairs.length; index += 2)
    byId.set(pairs[index] ?? -1, pairs[index + 1] ?? -1);
  const layers = ranks(ids.map((id) => byId.get(id) ?? -1));
  const hits = gridPoints().map(([x, y]) =>
    PIXEL.map(([dx, dy]) => {
      const target = app.core.hitTest(x + dx, y + dy);
      return target == null ? -1 : ids.indexOf(target);
    }),
  );
  await app.destroy();
  return { layers, hits };
}

describe("painted order", () => {
  for (const name of PAINT_FIXTURES) {
    it(name, async () => {
      const expected = await chromiumPaint(name);
      const actual = await headlessPaint(name);
      const out: Array<string> = [];
      for (const [index, layer] of expected.layers.entries())
        if (actual.layers[index] !== layer)
          out.push(
            `#${index} layer: chromium ${layer}; core ${actual.layers[index]}`,
          );
      const points = gridPoints();
      for (const [index, [hit]] of expected.hits.entries()) {
        const near = actual.hits[index] ?? [];
        if (hit == null || near.includes(hit)) continue;
        out.push(
          `hit at ${points[index]?.join(", ")}: chromium #${hit}; core #${near[0]}`,
        );
      }
      expect(out).toEqual([]);
    });
  }
});
