import type { SNElement } from "@sveltenative/core/internal/renderer";
import { render } from "@sveltenative/core/headless";
import { document as nativeDocument } from "@sveltenative/core/internal/renderer";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Geometry, Measured } from "#properties";
import { fixtures } from "#fixtures";
import {
  GEOMETRY_TOLERANCE,
  isSameStyle,
  PROPERTIES,
  PSEUDO_PROPERTIES,
  PSEUDOS,
  SEEK_FIXTURES,
  SEEK_PROPERTIES,
  SEEK_TIMES,
  SHAPES,
  SKIPPED,
  TOLERANCE,
} from "#properties";
import { seekDifferences } from "#seek";
import { startOracle, VIEWPORT } from "./harness.ts";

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
    `measure(${JSON.stringify(PROPERTIES)}, ${JSON.stringify(SHAPES)})`,
  );
  return { boxes, pseudos: await chromiumPseudos() };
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
  return { boxes: out, pseudos };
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

function styleDifferences(want: Measured, got: Measured): Array<string> {
  const skipped = SKIPPED[want.tag] ?? [];
  return PROPERTIES.filter(
    (property) =>
      !skipped.includes(property) &&
      !isSameStyle(want.styles[property], got.styles[property]),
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

describe("chromium oracle", () => {
  for (const name of fixtures.keys()) {
    if (name.startsWith("a11y:") || SEEK_FIXTURES.includes(name)) continue;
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
