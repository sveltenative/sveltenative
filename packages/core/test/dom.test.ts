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
    contentType: "text/html; charset=utf-8",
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

function prototypeMembers(): Record<string, Array<string>> {
  const found: Record<string, Array<string>> = {};
  const svg = "http://www.w3.org/2000/svg";
  const nodes: Array<Node> = [
    document.createTextNode(""),
    document.createComment(""),
    document.createDocumentFragment(),
    document.createElementNS("http://www.w3.org/1998/Math/MathML", "mi"),
    ..."a area audio base body button canvas data datalist details dialog div fieldset form h1 head hr html iframe img input label legend li link map meta meter ol optgroup option output p param picture pre progress q script select slot source span style table tbody td template textarea time title tr track ul video x-foo"
      .split(" ")
      .map((tag) => document.createElement(tag)),
    ..."a circle defs ellipse feBlend feImage filter foreignObject g image line linearGradient marker mask mpath path pattern polygon radialGradient rect script stop style svg symbol text textPath tspan use"
      .split(" ")
      .map((tag) => document.createElementNS(svg, tag)),
  ];
  for (const node of nodes)
    for (
      let prototype: unknown = Object.getPrototypeOf(node);
      typeof prototype === "object" &&
      prototype != null &&
      prototype !== Object.prototype;
      prototype = Object.getPrototypeOf(prototype)
    ) {
      const { name } = (prototype as { constructor: { name: string } })
        .constructor;
      found[name] ??= Object.getOwnPropertyNames(prototype);
    }
  return found;
}

it("puts every member on the prototype that Chromium puts it on", async () => {
  const expected = await page.evaluate(prototypeMembers);
  const ours = prototypeMembers();
  expect(new Set(Object.keys(ours))).toEqual(new Set(Object.keys(expected)));
  for (const [name, members] of Object.entries(ours))
    expect({
      name,
      extra: members.filter((member) => !expected[name]?.includes(member)),
    }).toEqual({ name, extra: [] });
});

function ownProperties(): Record<string, Array<string>> {
  const element = document.createElement("div");
  element.setAttribute("class", "a b");
  element.setAttribute("id", "x");
  element.append("text", document.createElement("span"));
  const host = document.createElement("div");
  const instances: Record<string, object> = {
    element,
    input: document.createElement("input"),
    svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    text: document.createTextNode("x"),
    comment: document.createComment("x"),
    fragment: document.createDocumentFragment(),
    shadowRoot: host.attachShadow({ mode: "open" }),
    document,
    classList: element.classList,
    attributes: element.attributes,
    attribute: element.attributes[0] ?? {},
    dataset: element.dataset,
    childNodes: element.childNodes,
    children: element.children,
    rect: element.getBoundingClientRect(),
    validity: document.createElement("input").validity,
  };
  return Object.fromEntries(
    Object.entries(instances).map(([name, instance]) => [
      name,
      Object.getOwnPropertyNames(instance),
    ]),
  );
}

it("keeps instance state off the instance, as Chromium does", async () => {
  expect(ownProperties()).toEqual(await page.evaluate(ownProperties));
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
