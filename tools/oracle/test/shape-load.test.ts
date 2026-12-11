import "#window";
import { installWindow, render } from "@sveltenative/core/headless";
import { afterAll, expect, it } from "vitest";
import {
  IMAGE_DELAY,
  isolatedFixture,
  ORACLE_TIMEOUT,
  startOracle,
} from "./harness.ts";

installWindow();

const FIXTURE = "ShapeLoad";
const IMAGE = "/delayed/triangle.svg";

type Lines = Array<[number, number]>;

const realFetch = fetch;
const oracle = await startOracle();
const { page } = oracle;

afterAll(async () => {
  await oracle.close();
});

await page.addInitScript(() => {
  Object.assign(globalThis, {
    lines: () => {
      const out: Array<[number, number]> = [];
      const text = document.querySelector("p")?.firstChild;
      if (text == null) return out;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const rect of range.getClientRects())
        if (rect.width > 0) out.push([rect.x, rect.y]);
      return out;
    },
  });
});

declare function lines(): Lines;

async function chromiumLines(): Promise<Lines> {
  return page.evaluate<Lines>("lines()");
}

function headlessLines(app: ReturnType<typeof render>): Lines {
  const paragraph = app.find((element) => element.localName === "p");
  return Array.from(app.textRects(paragraph), (rect): [number, number] => [
    rect.x,
    rect.y,
  ]);
}

it(
  "reflows text around a shape image that arrives after the first layout",
  async () => {
    await oracle.open(FIXTURE);
    const chromiumBefore = await chromiumLines();
    await page.waitForFunction(
      (before) => JSON.stringify(lines()) !== before,
      JSON.stringify(chromiumBefore),
      { timeout: IMAGE_DELAY * 5 },
    );
    const chromiumAfter = await chromiumLines();

    const base = new URL(page.url());
    const arrived = new Map<string, Uint8Array | null>();
    const component = await isolatedFixture(FIXTURE);
    const app = render(component, {
      viewport: oracle.viewport,
      cssImages: (url) => arrived.get(url),
    });
    await Promise.resolve();
    app.settle();
    const headlessBefore = headlessLines(app);
    const response = await realFetch(new URL(IMAGE, base));
    arrived.set(IMAGE, new Uint8Array(await response.arrayBuffer()));
    app.settle();
    const headlessAfter = headlessLines(app);
    await app.destroy();

    expect(chromiumAfter).not.toEqual(chromiumBefore);
    expect(headlessBefore).toEqual(chromiumBefore);
    expect(headlessAfter).toEqual(chromiumAfter);
  },
  ORACLE_TIMEOUT,
);
