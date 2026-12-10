import { chromium } from "playwright-core";
import { afterAll, describe, expect, it } from "vitest";
import { ReadableStream } from "web-streams-polyfill";
import { installWindow } from "#dom/window";
import { nativeHost } from "#renderer";
import { structuredClone } from "#web/clone";
import {
  AbortController,
  AbortSignal,
  CustomEvent,
  Event,
  EventTarget,
} from "#web/events";
import { Headers, Request, Response } from "#web/fetch";
import { FormData } from "#web/form-data";
import { IntersectionObserver } from "#web/intersection";
import { BroadcastChannel, MessagePort } from "#web/messaging";
import { WebSocket } from "#web/websocket";
import { XMLHttpRequest } from "#web/xhr";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";
import { probes } from "./fixtures/dom-probes.ts";
import { errorProbes } from "./fixtures/error-probes.ts";

render(Counter);
const host = nativeHost();
if (host == null) throw new Error("the headless host is not connected");
const ORIGIN = "http://app.test/";
host.url = ORIGIN;
installWindow();
Object.assign(globalThis, { FormData, WebSocket, XMLHttpRequest });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.route(`${ORIGIN}**`, async (route) =>
  route.fulfill({
    body: "<!doctype html><html><head></head><body></body></html>",
    contentType: "text/html",
  }),
);
await page.goto(ORIGIN);

afterAll(async () => {
  await browser.close();
});

describe("the DOM facade matches Chromium", () => {
  for (const [name, probe] of Object.entries(probes)) {
    it(name, async () => {
      const expected: unknown = await page.evaluate(
        `({ ${probe.toString()} })[${JSON.stringify(name)}]()`,
      );
      expect(await probe()).toEqual(expected);
    });
  }
});

const web: typeof globalThis = Object.assign(
  Object.create(globalThis) as typeof globalThis,
  {
    AbortController,
    AbortSignal,
    BroadcastChannel,
    CustomEvent,
    Event,
    EventTarget,
    FormData,
    Headers,
    IntersectionObserver,
    MessagePort,
    ReadableStream,
    Request,
    Response,
    structuredClone,
  },
);

describe("web API errors match Chromium", () => {
  for (const [name, probe] of Object.entries(errorProbes)) {
    it(name, async () => {
      const expected: unknown = await page.evaluate(
        `({ ${probe.toString()} })[${JSON.stringify(name)}](globalThis)`,
      );
      const actual = await probe(web);
      expect(actual).toEqual(expected);
    });
  }
});
