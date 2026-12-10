import { installWindow, render } from "@sveltenative/core/headless";
import { afterAll, describe, expect, it } from "vitest";
import { fixtures } from "#fixtures";
import { startOracle, VIEWPORT } from "./harness.ts";

installWindow();

const FIXTURE = "Selection";

const oracle = await startOracle("selection");
const { page } = oracle;
await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

afterAll(async () => {
  await oracle.close();
});

type Tools = {
  pick: (id: string) => HTMLElement;
  measure: (range: Range) => unknown;
  text: (node: Node | null) => Text;
  name: (node: Node | null | undefined) => string;
};

type Case = (document: Document, tools: Tools) => unknown;

function tools(document: Document): Tools {
  return {
    pick: (id) => {
      const found = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (found == null) throw new Error(`no ${id}`);
      return found as HTMLElement;
    },
    measure: (range) => {
      const boxes = [
        range.getBoundingClientRect(),
        ...range.getClientRects(),
      ].map((rect) => [rect.x, rect.y, rect.width, rect.height]);
      return { rects: boxes.slice(1), bounds: boxes[0] };
    },
    text: (node) => {
      if (node?.nodeType !== 3) throw new Error("not a text node");
      return node as Text;
    },
    name: (node) => {
      if (node == null) return "null";
      if (node.nodeType === 3)
        return `#text:${(node.textContent ?? "").slice(0, 6)}`;
      return (node as Element).localName;
    },
  };
}

const RECTS: Record<string, Case> = {
  "across elements": (document, { pick, measure, text }) => {
    const mixed = pick("mixed");
    const italic = mixed.querySelector("i");
    const range = document.createRange();
    range.setStart(text(mixed.firstChild), 2);
    range.setEnd(text(italic?.firstChild ?? null), 3);
    return measure(range);
  },
  "whole paragraph": (document, { pick, measure }) => {
    const range = document.createRange();
    range.selectNodeContents(pick("mixed"));
    return measure(range);
  },
  "selected node": (document, { pick, measure }) => {
    const range = document.createRange();
    range.selectNode(pick("second"));
    return measure(range);
  },
  "line wraps": (document, { pick, measure, text }) => {
    const node = text(pick("wrap").firstChild);
    const range = document.createRange();
    range.setStart(node, 6);
    range.setEnd(node, 30);
    return measure(range);
  },
  "ends at a wrap": (document, { pick, measure, text }) => {
    const node = text(pick("wrap").firstChild);
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 11);
    return measure(range);
  },
  "collapsed whitespace": (document, { pick, measure, text }) => {
    const spaces = pick("spaces");
    const first = text(spaces.firstChild);
    const inner = text(spaces.firstElementChild?.firstChild ?? null);
    const range = (start: number, end: number): Range => {
      const created = document.createRange();
      created.setStart(first, start);
      created.setEnd(first, end);
      return created;
    };
    const across = document.createRange();
    across.setStart(first, 7);
    across.setEnd(inner, 3);
    return [
      measure(range(1, 3)),
      measure(range(2, 5)),
      measure(range(0, 7)),
      measure(range(7, 10)),
      measure(across),
    ];
  },
  caret: (document, { pick, measure, text }) => {
    const node = text(pick("second").firstChild);
    const range = document.createRange();
    range.setStart(node, 3);
    return measure(range);
  },
  "right to left": (document, { pick, measure, text }) => {
    const rtl = pick("rtl");
    const node = text(rtl.firstChild);
    const range = document.createRange();
    range.setStart(node, 1);
    range.setEnd(text(rtl.querySelector("b")?.firstChild ?? null), 2);
    const inside = document.createRange();
    inside.setStart(node, 1);
    inside.setEnd(node, 6);
    return [measure(range), measure(inside)];
  },
  bidi: (document, { pick, measure, text }) => {
    const node = text(pick("bidi").firstChild);
    const range = document.createRange();
    range.setStart(node, 2);
    range.setEnd(node, 6);
    return measure(range);
  },
  "across paragraphs and a list": (document, { pick, measure, text }) => {
    const list = pick("list");
    const range = document.createRange();
    range.setStart(text(pick("second").firstChild), 7);
    range.setEnd(text(list.querySelectorAll("li")[1]?.firstChild ?? null), 2);
    return measure(range);
  },
  "preserved and transformed": (document, { pick, measure, text }) => {
    const pre = text(pick("pre").firstChild);
    const upper = text(pick("upper").firstChild);
    const range = (node: Text, start: number, end: number): Range => {
      const created = document.createRange();
      created.setStart(node, start);
      created.setEnd(node, end);
      return created;
    };
    return [
      measure(range(pre, 2, 13)),
      measure(range(upper, 3, 6)),
      measure(range(upper, 5, 8)),
    ];
  },
};

const OTHERS: Record<string, Case> = {
  "caret from point": (document, { name }) => {
    const points: Array<[number, number]> = [
      [13, 5],
      [16, 5],
      [-3, 5],
      [300, 5],
      [26, 25],
      [99, 30],
      [5, 64],
      [200, 52],
      [380, 52],
      [12, 90],
      [12, 400],
      [5, 180],
      [12, 136],
      [302, 145],
      [376, 145],
      [44, 161],
    ];
    const legacy: {
      caretRangeFromPoint: (x: number, y: number) => Range | null;
    } = document;
    return points.map(([x, y]) => {
      const position = document.caretPositionFromPoint(x, y);
      const range = legacy.caretRangeFromPoint(x, y);
      return [
        name(position?.offsetNode),
        position?.offset,
        name(range?.startContainer),
        range?.startOffset,
        range?.collapsed,
      ];
    });
  },
  "user-select": (document) =>
    [...document.querySelectorAll("[data-id], [data-id] *")].map((element) => {
      const style = getComputedStyle(element);
      return [
        element.localName,
        style.getPropertyValue("user-select"),
        style.getPropertyValue("-webkit-user-select"),
      ];
    }),
  "user-select support": () =>
    ["auto", "none", "text", "all", "contain", "element"].map((value) => [
      CSS.supports("user-select", value),
      CSS.supports("-webkit-user-select", value),
    ]),
  "::selection colors": (document) =>
    [
      ...document.querySelectorAll(
        "[data-id='painted'], [data-id='painted'] *, [data-id='second']",
      ),
    ].map((element) => {
      const style = getComputedStyle(element, "::selection");
      return [style.color, style.backgroundColor];
    }),
};

async function chromium(probe: Case): Promise<unknown> {
  await oracle.open(FIXTURE);
  return page.evaluate(
    `(${probe.toString()})(document, (${tools.toString()})(document))`,
  );
}

async function headless(probe: Case): Promise<unknown> {
  const component = fixtures.get(FIXTURE);
  if (component == null) throw new Error(`unknown fixture ${FIXTURE}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  const result = probe(document, tools(document));
  await app.destroy();
  return result;
}

describe("range geometry matches Chromium", () => {
  for (const [name, probe] of Object.entries(RECTS))
    it(name, async () => {
      const ours = await headless(probe);
      const theirs = await chromium(probe);
      expect(ours).toEqual(theirs);
    });
});

describe("selection styles and hit testing match Chromium", () => {
  for (const [name, probe] of Object.entries(OTHERS))
    it(name, async () => {
      const ours = await headless(probe);
      const theirs = await chromium(probe);
      expect(ours).toEqual(theirs);
    });
});
