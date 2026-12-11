import { chromium } from "playwright-core";
import { afterAll, expect, inject, it } from "vitest";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

type Scenario = () => Promise<unknown>;

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.setContent("<!doctype html><html><body></body></html>");

afterAll(async () => {
  await browser.close();
});

async function compare(scenario: Scenario): Promise<void> {
  const expected = await page.evaluate(scenario);
  const app = render(Counter);
  try {
    expect(await scenario()).toEqual(expected);
  } finally {
    await app.destroy();
  }
}

it("gives an inserted iframe an about:blank document and window", async () => {
  await compare(async () => {
    const root = document.body;
    const frame = document.createElement("iframe");
    const log: Array<string> = [];
    frame.addEventListener("load", () => {
      log.push(`load ${String(frame.contentDocument?.URL)}`);
    });
    const before = [frame.contentDocument, frame.contentWindow];
    root.append(frame);
    log.push("inserted");
    const content = frame.contentDocument;
    const view = frame.contentWindow;
    const result = {
      before,
      log,
      document: [
        content?.URL,
        content?.readyState,
        content?.documentElement.outerHTML,
        content?.compatMode,
        content?.contentType,
        content?.defaultView === view,
      ],
      window: [
        Object.is(view?.parent, globalThis),
        Object.is(view?.top, globalThis),
        view?.self === view,
        view?.frames === view,
        view?.frameElement === frame,
        view?.document === content,
        view?.location.href,
        view?.closed,
        view?.opener,
        view?.length,
      ],
    };
    frame.remove();
    return {
      ...result,
      removed: [frame.contentDocument, frame.contentWindow, view?.closed],
    };
  });
});

it("renders and measures content the parent puts in the frame", async () => {
  await compare(async () => {
    const frame = document.createElement("iframe");
    frame.style.cssText =
      "position: absolute; left: 0; top: 0; border: 2px solid; padding: 3px";
    document.body.append(frame);
    const content = frame.contentDocument;
    if (content == null) return null;
    content.open();
    const write = Reflect.get(content, "write");
    write.call(
      content,
      "<!doctype html><title>Written</title><style>p { margin: 0; height: 40px; color: rgb(200, 0, 0) } .wide { width: 50% }</style><p id=first>one</p><p class=wide>two</p>",
    );
    content.close();
    const style = document.createElement("style");
    style.textContent = "p { color: rgb(9, 9, 9); height: 5px }";
    document.head.append(style);
    document.body.style.color = "rgb(5, 6, 7)";
    const view = frame.contentWindow;
    const wide = content.querySelector(".wide");
    const first = content.querySelector("#first");
    const [frameBox, firstBox, wideBox] = [frame, first, wide].map(
      (element) => {
        const rect = element?.getBoundingClientRect();
        return rect == null ? [] : [rect.x, rect.y, rect.width, rect.height];
      },
    );
    const result = {
      title: content.title,
      mode: content.compatMode,
      url: content.URL,
      frame: frameBox,
      viewport: [view?.innerWidth, view?.innerHeight],
      first: firstBox,
      wide: wideBox,
      offsets: [
        Reflect.get(first ?? {}, "offsetTop"),
        Reflect.get(first ?? {}, "offsetLeft"),
        Reflect.get(first ?? {}, "offsetHeight"),
        first == null
          ? null
          : Reflect.get(first, "offsetParent") === content.body,
      ],
      sizes: [
        content.body.offsetHeight,
        content.body.scrollHeight,
        content.documentElement.scrollHeight,
        content.documentElement.clientWidth,
        content.documentElement.clientHeight,
      ],
      color: first == null ? null : getComputedStyle(first).color,
      inherited: getComputedStyle(content.body).color,
      hits: [
        content.elementFromPoint(20, 20) === first,
        content.elementFromPoint(20, 60) === wide,
        document.elementFromPoint(
          frame.offsetLeft + 20,
          frame.offsetTop + 20,
        ) === frame,
      ],
    };
    style.remove();
    document.body.style.color = "";
    frame.remove();
    return result;
  });
});

it("loads srcdoc after insertion and again when it changes", async () => {
  await compare(async () => {
    const frame = document.createElement("iframe");
    frame.srcdoc =
      "<style>body { background: rgb(1, 2, 3) }</style><p>from srcdoc</p>";
    const loaded = async (): Promise<void> =>
      new Promise((resolve) => {
        frame.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });
    const first = loaded();
    document.body.append(frame);
    const initial = frame.contentDocument;
    const view = frame.contentWindow;
    const sync = [initial?.URL, initial?.body.getHTML()];
    await first;
    const content = frame.contentDocument;
    const result = {
      sync,
      replaced: content !== initial,
      sameWindow: frame.contentWindow === view,
      url: content?.URL,
      mode: content?.compatMode,
      markup: content?.body.getHTML(),
      background:
        content == null ? null : getComputedStyle(content.body).backgroundColor,
      stale: initial?.defaultView,
    };
    const second = loaded();
    frame.srcdoc = "<p>changed</p>";
    await second;
    frame.remove();
    return {
      ...result,
      changed: [frame.isConnected, view?.document.body.getHTML()],
    };
  });
});

it("edits a designMode frame through execCommand", async () => {
  await compare(async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const content = frame.contentDocument;
    if (content == null) return null;
    content.designMode = "on";
    content.body.focus();
    const command = (...args: Array<unknown>): unknown =>
      Reflect.apply(
        Reflect.get(content, "execCommand") as (
          ...values: Array<unknown>
        ) => unknown,
        content,
        args,
      );
    const wasInserted = command("insertText", false, "typed");
    const focused = [
      document.activeElement === frame,
      content.activeElement === content.body,
      content.body.isContentEditable,
    ];
    command("selectAll");
    const wasBold = command("bold");
    const result = {
      mode: content.designMode,
      wasInserted,
      focused,
      wasBold,
      markup: content.body.getHTML(),
    };
    frame.remove();
    return result;
  });
});

it("keeps the frame's events inside the frame", async () => {
  await compare(async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const content = frame.contentDocument;
    const view = frame.contentWindow;
    if (content == null || view == null) return null;
    content.body.setHTMLUnsafe("<button>press</button>");
    const seen: Array<unknown> = [];
    const parent = (): void => {
      seen.push("parent");
    };
    addEventListener("click", parent);
    content.addEventListener("click", () => {
      seen.push("document");
    });
    view.addEventListener("click", (event) => {
      seen.push(["window", event.currentTarget === view]);
    });
    content.querySelector("button")?.click();
    removeEventListener("click", parent);
    const message = new Promise((resolve) => {
      view.addEventListener("message", (event) => {
        resolve([event.data, Object.is(event.source, globalThis)]);
      });
    });
    view.postMessage({ hello: 1 }, "*");
    const result = { seen, message: await message };
    frame.remove();
    return result;
  });
});

it("sizes viewport units and media queries by the frame's viewport", async () => {
  await compare(async () => {
    const frame = document.createElement("iframe");
    frame.style.cssText =
      "width: 200px; height: 100px; border: 2px solid; padding: 3px";
    document.body.append(frame);
    const content = frame.contentDocument;
    const view = frame.contentWindow;
    if (content == null || view == null) return null;
    content.open();
    Reflect.get(content, "write").call(
      content,
      "<!doctype html><style>div { width: 50vw; height: 10vh } @media (max-width: 250px) { p { color: rgb(1, 2, 3) } } @media (min-width: 300px) { p { color: rgb(9, 9, 9) } }</style><div></div><p>x</p>",
    );
    content.close();
    const read = (): Array<unknown> => {
      const box = content.querySelector("div")?.getBoundingClientRect();
      const paragraph = content.querySelector("p");
      return [
        box?.width,
        box?.height,
        paragraph == null ? null : getComputedStyle(paragraph).color,
        view.matchMedia("(max-width: 250px)").matches,
        view.innerWidth,
        view.innerHeight,
      ];
    };
    const small = read();
    frame.style.width = "400px";
    const large = read();
    const query = view.matchMedia("(max-width: 250px)");
    const changes: Array<boolean> = [];
    query.addEventListener("change", (event) => {
      changes.push(event.matches);
    });
    frame.style.width = "100px";
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    return { small, large, narrow: read(), changes };
  });
});
