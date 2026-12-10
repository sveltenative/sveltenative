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
  const host = document.createElement("div");
  host.setAttribute("id", "x");
  const nodes: Array<object> = [
    document,
    host.attachShadow({ mode: "open" }),
    host.getAttributeNode("id") ?? {},
    document.createTextNode(""),
    document.createComment(""),
    document.createDocumentFragment(),
    document.createElementNS("http://www.w3.org/1998/Math/MathML", "mi"),
    document.createElementNS("urn:x", "foo"),
    ..."a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog dir div dl dt em embed fieldset figure font footer form frame frameset h1 h2 head header hr html i iframe img input ins kbd label legend li link main map marquee menu meta meter nav noscript object ol optgroup option output p param picture pre progress q s samp script search section select selectedcontent slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr x-foo xmp"
      .split(" ")
      .map((tag) => document.createElement(tag)),
    ..."a animate animateMotion animateTransform circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter foreignObject g image line linearGradient marker mask metadata mpath path pattern polygon polyline radialGradient rect script set stop style svg switch symbol text textPath title tspan unknownThing use view"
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
      found[name] ??= Object.getOwnPropertyNames(prototype).toSorted(
        (left, right) => left.localeCompare(right),
      );
    }
  return found;
}

const MEDIA_AND_CANVAS_PENDING: Record<string, Array<string>> = {
  HTMLCanvasElement: [
    "captureElementImage",
    "captureStream",
    "clearElementGeometry",
    "getElementImageDefaultSize",
    "getElementTransform",
    "requestPaint",
    "updateElementGeometry",
  ],
  HTMLMediaElement: [
    "addTextTrack",
    "captureStream",
    "controlsList",
    "remote",
    "setSinkId",
    "sinkId",
    "textTracks",
    "webkitAudioDecodedByteCount",
    "webkitVideoDecodedByteCount",
  ],
  HTMLTrackElement: ["readyState", "track"],
  HTMLVideoElement: [
    "getVideoPlaybackQuality",
    "requestPictureInPicture",
    "webkitDecodedFrameCount",
    "webkitDroppedFrameCount",
  ],
};

const compare = (left: string, right: string): number =>
  left < right ? -1 : Number(left > right);

it("puts exactly Chromium's members on each prototype", async () => {
  const expected = await page.evaluate(prototypeMembers);
  const ours = prototypeMembers();
  expect(Object.keys(ours).toSorted(compare)).toEqual(
    Object.keys(expected).toSorted(compare),
  );
  for (const [name, members] of Object.entries(expected)) {
    const pending = MEDIA_AND_CANVAS_PENDING[name] ?? [];
    expect({
      name,
      members: ours[name]?.filter((member) => !pending.includes(member)),
    }).toEqual({
      name,
      members: members.filter((member) => !pending.includes(member)),
    });
  }
});

function ownProperties(): Record<string, Array<string>> {
  const make = (name: string, ...args: Array<unknown>): object =>
    Reflect.construct(
      Reflect.get(globalThis, name) as new (...rest: Array<unknown>) => object,
      args,
    );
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
    abort: make("AbortController"),
    implementation: document.implementation,
    doctype: document.doctype ?? {},
    form: document.createElement("form"),
    select: document.createElement("select"),
    options: document.createElement("select").options,
    xpath: document.evaluate("/", document, null, 0, null),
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
