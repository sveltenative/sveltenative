import { installWindow } from "@sveltenative/core/headless";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { afterAll, describe, expect, it } from "vitest";
import { ahem } from "#ahem";
import { DRAWINGS, measure } from "#canvas";

type Image = { data: Array<number>; width: number; height: number };

installWindow();

const browser = await chromium.launch();
const page = await browser.newPage();
await page.evaluate(
  async (bytes) => {
    const face = new FontFace("Ahem", new Uint8Array(bytes));
    document.fonts.add(await face.load());
  },
  [...Buffer.from(ahem())],
);

afterAll(async () => {
  await browser.close();
});

function context(
  width: number,
  height: number,
): OffscreenCanvasRenderingContext2D {
  const found = new OffscreenCanvas(width, height).getContext("2d");
  if (found == null) throw new Error("no 2d context");
  return found;
}

async function chromiumContext(width: number, height: number) {
  return page.evaluateHandle(
    ([w, h]) => {
      const found = new OffscreenCanvas(w, h).getContext("2d");
      if (found == null) throw new Error("no 2d context");
      return found;
    },
    [width, height] as const,
  );
}

function channelDifference(
  expected: Image,
  actual: Image,
  from: number,
  to: number,
): number {
  let difference = 0;
  for (let channel = 0; channel < 4; channel++)
    difference = Math.max(
      difference,
      Math.abs(
        (expected.data[from + channel] ?? 0) - (actual.data[to + channel] ?? 0),
      ),
    );
  return difference;
}

function nearest(expected: Image, actual: Image, x: number, y: number): number {
  const { width, height } = expected;
  let best = 255;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      best = Math.min(
        best,
        channelDifference(
          expected,
          actual,
          (ny * width + nx) * 4,
          (y * width + x) * 4,
        ),
      );
    }
  return best;
}

function compare(
  expected: Image,
  actual: Image,
  tolerance: number,
): { share: number; wrong: number } {
  let off = 0;
  let wrong = 0;
  for (let y = 0; y < expected.height; y++)
    for (let x = 0; x < expected.width; x++) {
      const difference = nearest(expected, actual, x, y);
      if (difference > tolerance) off++;
      if (difference > 64) wrong++;
    }
  return { share: off / (expected.width * expected.height), wrong };
}

describe("canvas against Chromium", () => {
  for (const {
    name,
    draw,
    width = 100,
    height = 100,
    tolerance = 16,
  } of DRAWINGS) {
    it(name, async () => {
      const remote = await chromiumContext(width, height);
      await remote.evaluate(draw);
      const expected = {
        width,
        height,
        data: await remote.evaluate(
          (ctx, [w, h]) => [...ctx.getImageData(0, 0, w, h).data],
          [width, height] as const,
        ),
      };
      const local = context(width, height);
      draw(local);
      const actual = {
        width,
        height,
        data: [...local.getImageData(0, 0, width, height).data],
      };
      const { share, wrong } = compare(expected, actual, tolerance);
      expect({
        share: share > 0.02 ? share : 0,
        wrong: wrong > 20 ? wrong : 0,
      }).toEqual({ share: 0, wrong: 0 });
    });
  }

  it("measures text like Chromium", async () => {
    const remote = await chromiumContext(1, 1);
    expect(measure(context(1, 1))).toEqual(await remote.evaluate(measure));
  });
});
