import { installWindow } from "@sveltenative/core/headless";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { afterAll, describe, expect, inject, it } from "vitest";
import { ahem } from "#ahem";
import { DRAWINGS, measure } from "#canvas";
import { phone } from "#phone";
import { mismatch } from "#pixels";

installWindow();

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage(phone());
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
      expect(mismatch(expected, actual, tolerance)).toEqual({
        share: 0,
        wrong: 0,
      });
    });
  }

  it("measures text like Chromium", async () => {
    const remote = await chromiumContext(1, 1);
    expect(measure(context(1, 1))).toEqual(await remote.evaluate(measure));
  });
});
