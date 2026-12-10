import { installWindow, render } from "@sveltenative/core/headless";
import { nativeHost } from "@sveltenative/core/internal/renderer";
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

type Step = ["long" | "tap", string, number, number];

const GESTURES: Record<string, Array<Step>> = {
  "long press selects a word": [["long", "mixed", 22, 7]],
  "long press inside nested inline elements": [["long", "mixed", 133, 7]],
  "long press on a space places a caret": [["long", "mixed", 47, 7]],
  "long press on a wrapped line": [["long", "wrap", 25, 21]],
  "long press after a line ends": [["long", "second", 300, 7]],
  "long press on user-select none": [
    ["tap", "second", 22, 7],
    ["long", "none", 22, 7],
  ],
  "long press on user-select all": [["long", "all", 5, 7]],
  "long press on user-select text inside none": [["long", "text", 75, 7]],
  "long press on transformed text": [["long", "upper", 25, 7]],
  "tap places a caret": [
    ["long", "second", 22, 7],
    ["tap", "wrap", 32, 7],
  ],
  "tap on user-select all": [["tap", "all", 5, 7]],
};

function selectionState(document: Document): unknown {
  const selection = document.getSelection();
  const [anchor, focus] = [selection?.anchorNode, selection?.focusNode].map(
    (node) =>
      node == null
        ? "null"
        : `${node.nodeName}:${(node.textContent ?? "").trim().slice(0, 8)}`,
  );
  return [
    selection?.type,
    anchor,
    selection?.anchorOffset,
    focus,
    selection?.focusOffset,
    selection?.toString(),
  ];
}

function pointOf(
  document: Document,
  [, id, dx, dy]: Step,
): { x: number; y: number } {
  const box = document
    .querySelector(`[data-id="${CSS.escape(id)}"]`)
    ?.getBoundingClientRect();
  return { x: (box?.x ?? 0) + dx, y: (box?.y ?? 0) + dy };
}

async function chromiumGestures(steps: Array<Step>): Promise<unknown> {
  await oracle.open(FIXTURE);
  const session = await page.context().newCDPSession(page);
  for (const step of steps) {
    const { x, y } = await page.evaluate<{ x: number; y: number }>(
      `(${pointOf.toString()})(document, ${JSON.stringify(step)})`,
    );
    await session.send("Input.synthesizeTapGesture", {
      x,
      y,
      duration: step[0] === "long" ? 1200 : 50,
      tapCount: 1,
      gestureSourceType: "touch",
    });
    await page.waitForTimeout(400);
  }
  await session.detach();
  return page.evaluate(`(${selectionState.toString()})(document)`);
}

async function headlessGestures(steps: Array<Step>): Promise<unknown> {
  const component = fixtures.get(FIXTURE);
  if (component == null) throw new Error(`unknown fixture ${FIXTURE}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  for (const step of steps) {
    const { x, y } = pointOf(document, step);
    if (step[0] === "long") app.longPressAt(x, y);
    else app.tapAt(x, y);
  }
  const result = selectionState(document);
  await app.destroy();
  return result;
}

describe("touch selection matches Chromium", () => {
  for (const [name, steps] of Object.entries(GESTURES))
    it(name, async () => {
      const ours = await headlessGestures(steps);
      const theirs = await chromiumGestures(steps);
      expect(ours).toEqual(theirs);
    });
});

const WORDS: Array<[id: string, index: number, word: string]> = [
  ["zh", 1, "中华"],
  ["zh", 3, "人民"],
  ["zh", 5, "共和国"],
  ["zh", 8, "成立"],
  ["zh", 9, "了"],
  ["zh-food", 2, "喜欢"],
  ["zh-food", 3, "吃"],
  ["zh-food", 5, "苹果"],
  ["ja", 1, "吾輩"],
  ["ja", 3, "猫"],
  ["ja", 6, "ある"],
  ["ja-cat", 1, "が"],
  ["ja-cat", 3, "好き"],
  ["ja-cat", 4, "です"],
  ["mixed", 2, "hello"],
  ["mixed", 6, "世界"],
  ["tr", 2, "İstanbul'da"],
  ["tr", 13, "güzel"],
  ["tr", 20, "çiçekler"],
  ["latin", 1, "naïve"],
  ["latin", 15, "lait"],
  ["latin", 21, "don't"],
  ["canceled", 11, "menu"],
  ["link", 6, ""],
];

const DICTIONARY = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

function letterPoint(
  document: Document,
  [id, index]: [string, number],
): { x: number; y: number } {
  const element = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  const walker = document.createTreeWalker(
    element ?? document.body,
    NodeFilter.SHOW_TEXT,
  );
  let node = walker.nextNode();
  while (node != null && (node.textContent ?? "").trim() === "")
    node = walker.nextNode();
  const text = node?.textContent ?? "";
  const at = text.length - text.trimStart().length + index;
  const range = document.createRange();
  if (node != null) {
    range.setStart(node, at);
    range.setEnd(node, at + 1);
  }
  const box = range.getBoundingClientRect();
  return { x: box.x + box.width * 0.3, y: box.y + box.height / 2 };
}

function icuBreaks(text: string): Array<number> {
  const breaks = [0];
  const segments = new Intl.Segmenter("und", { granularity: "word" }).segment(
    text,
  );
  for (const { index, segment } of segments)
    breaks.push(index + segment.length);
  return text === "" ? [] : breaks;
}

async function chromiumWord(id: string, index: number): Promise<string> {
  await oracle.open("SelectionWords");
  const { x, y } = await page.evaluate<{ x: number; y: number }>(
    `(${letterPoint.toString()})(document, ${JSON.stringify([id, index])})`,
  );
  const session = await page.context().newCDPSession(page);
  await session.send("Input.synthesizeTapGesture", {
    x,
    y,
    duration: 1200,
    tapCount: 1,
    gestureSourceType: "touch",
  });
  await page.waitForTimeout(400);
  await session.detach();
  return page.evaluate(() => document.getSelection()?.toString() ?? "");
}

async function headlessWord(
  id: string,
  index: number,
  breaks?: (text: string) => Array<number>,
): Promise<string> {
  const component = fixtures.get("SelectionWords");
  if (component == null) throw new Error("unknown fixture SelectionWords");
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  const host = nativeHost();
  if (host == null) throw new Error("no host");
  expect(host.wordBreaks).toBeUndefined();
  if (breaks != null) host.wordBreaks = breaks;
  document.getSelection()?.removeAllRanges();
  const { x, y } = letterPoint(document, [id, index]);
  app.longPressAt(x, y);
  const result = document.getSelection()?.toString() ?? "";
  await app.destroy();
  return result;
}

describe("long press finds the words that Chromium finds", () => {
  for (const [id, index, word] of WORDS)
    it(`${id} at ${index}`, async () => {
      expect(await chromiumWord(id, index)).toBe(word);
      expect(await headlessWord(id, index, icuBreaks)).toBe(word);
      if (!DICTIONARY.test(word))
        expect(await headlessWord(id, index)).toBe(word);
    });
});

const STYLED: Set<string> = new Set(["a partial paragraph"]);

function unscoped(html: string): string {
  return html.replaceAll(/ ?svelte-\w+/g, "").replaceAll(' class=""', "");
}

const COPIES: Record<string, (document: Document) => void> = {
  "a partial paragraph": (document) => {
    const text = document.querySelector("[data-id='mixed']")?.firstChild;
    const italic = document.querySelector("[data-id='mixed'] i")?.firstChild;
    if (text == null || italic == null) return;
    document.getSelection()?.setBaseAndExtent(text, 5, italic, 4);
  },
  "across blocks, a list, and unselectable text": (document) => {
    const from = document.querySelector("[data-id='second']")?.firstChild;
    const to = document.querySelector("[data-id='all'] b")?.firstChild;
    if (from == null || to == null) return;
    document.getSelection()?.setBaseAndExtent(from, 3, to, 2);
  },
  "preserved and transformed text": (document) => {
    const from = document.querySelector("[data-id='pre']")?.firstChild;
    const to = document.querySelector("[data-id='upper']")?.firstChild;
    if (from == null || to == null) return;
    document.getSelection()?.setBaseAndExtent(from, 0, to, 8);
  },
};

function copy(document: Document): void {
  const legacy: { execCommand: (command: string) => boolean } = document;
  legacy.execCommand("copy");
}

async function chromiumCopy(
  setup: (document: Document) => void,
): Promise<{ text: string; html: string }> {
  await oracle.open(FIXTURE);
  await page.evaluate(
    `(${setup.toString()})(document); (${copy.toString()})(document)`,
  );
  return page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const read = async (type: string): Promise<string> => {
      if (item?.types.includes(type) !== true) return "";
      const blob = await item.getType(type);
      return blob.text();
    };
    return { text: await read("text/plain"), html: await read("text/html") };
  });
}

async function headlessCopy(
  setup: (document: Document) => void,
): Promise<{ text: string; html: string }> {
  const component = fixtures.get(FIXTURE);
  if (component == null) throw new Error(`unknown fixture ${FIXTURE}`);
  const app = render(component, { viewport: VIEWPORT });
  app.settle();
  setup(document);
  copy(document);
  const result = app.copied() ?? { text: "", html: "" };
  await app.destroy();
  return result;
}

describe("copying a selection matches Chromium", () => {
  for (const [name, setup] of Object.entries(COPIES))
    it(name, async () => {
      const ours = await headlessCopy(setup);
      const theirs = await chromiumCopy(setup);
      expect(ours.text).toBe(theirs.text);
      if (!STYLED.has(name))
        expect(unscoped(ours.html)).toBe(
          unscoped(theirs.html.replaceAll(/ style="[^"]*"/g, "")),
        );
    });
});
