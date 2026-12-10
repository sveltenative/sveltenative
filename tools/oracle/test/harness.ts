import "#window";
import type { Page } from "playwright-core";
import { sveltenative } from "@sveltenative/core/vite";
import { Buffer } from "node:buffer";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { vi } from "vitest";
import { ahem } from "#ahem";
import { fixtures } from "#fixtures";

export const VIEWPORT = { width: 390, height: 844 };

export type Oracle = {
  page: Page;
  open: (name: string) => Promise<void>;
  close: () => Promise<void>;
};

export async function startOracle(
  name: string,
  deviceScaleFactor = 1,
): Promise<Oracle> {
  const server = await createServer({
    root: new URL("..", import.meta.url).pathname,
    cacheDir: new URL(`../node_modules/.vite/${name}`, import.meta.url)
      .pathname,
    configFile: false,
    logLevel: "error",
    mode: "development",
    plugins: sveltenative(),
    server: {
      port: 0,
      hmr: false,
      fs: { allow: [new URL("../../..", import.meta.url).pathname] },
    },
  });
  await server.listen();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor });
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
  const base = server.resolvedUrls?.local[0] ?? "";
  const open = async (fixture: string): Promise<void> => {
    await page.goto(`${base}?fixture=${encodeURIComponent(fixture)}`);
    await page.waitForSelector("body[data-ready]");
  };
  const [first = ""] = fixtures.keys();
  await open(first);
  return {
    page,
    open,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
