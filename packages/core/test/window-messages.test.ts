import { chromium } from "playwright-core";
import { afterAll, expect, inject, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

const app = render(Counter);
installWindow();

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");

afterAll(async () => {
  await browser.close();
  await app.destroy();
});

async function messages(): Promise<Record<string, unknown>> {
  const got: Array<unknown> = [];
  const listener = (event: MessageEvent): void => {
    got.push([
      event.data instanceof ArrayBuffer ? event.data.byteLength : event.data,
      event.origin === location.origin,
      event.source === globalThis,
      event.isTrusted,
      event.ports.length,
      event.cancelable,
      event.bubbles,
    ]);
  };
  addEventListener("message", listener);
  const order: Array<string> = [];
  const onOrder = (): void => {
    order.push("message");
  };
  addEventListener("message", onOrder, { once: true });
  queueMicrotask(() => {
    order.push("microtask");
  });
  postMessage("zero", "*");
  order.push("sync");
  postMessage({ a: 1 }, "/");
  postMessage("options", { targetOrigin: "*" });
  postMessage("default");
  postMessage("elsewhere", "https://example.com");
  postMessage("port", "*", [new MessageChannel().port1]);
  const buffer = new ArrayBuffer(8);
  postMessage(buffer, { transfer: [buffer] });
  const errors: Array<string> = [];
  for (const args of [[], [1, "nope"], [(): void => {}, "*"]])
    try {
      Reflect.apply(postMessage, globalThis, args);
    } catch (error) {
      errors.push(String(error));
    }
  await new Promise((resolve) => setTimeout(resolve, 50));
  removeEventListener("message", listener);
  return {
    got,
    order,
    errors,
    detached: buffer.byteLength,
    length: postMessage.length,
    name: postMessage.name,
  };
}

it("posts messages to its own window like Chromium", async () => {
  expect(await messages()).toEqual(await page.evaluate(messages));
});
