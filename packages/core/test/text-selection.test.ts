import { afterEach, expect, it } from "vitest";
import type { Headless } from "@sveltenative/core/headless";
import { nativeHost, document as root } from "#renderer";
import { render } from "@sveltenative/core/headless";
import TextSelection from "./fixtures/TextSelection.svelte";

function asDocument(value: object): Document {
  return value as Document;
}

const document = asDocument(root);
const apps: Array<Headless> = [];
const listeners: Array<[string, (event: Event) => void]> = [];

function listen(type: string, listener: (event: Event) => void): void {
  listeners.push([type, listener]);
  document.addEventListener(type, listener);
}

function open(): Headless {
  const app = render(TextSelection);
  apps.push(app);
  return app;
}

afterEach(async () => {
  for (const [type, listener] of listeners.splice(0))
    document.removeEventListener(type, listener);
  document.getSelection()?.removeAllRanges();
  for (const app of apps.splice(0)) await app.destroy();
});

async function changes(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

it("selects a word on long press and shows highlights, handles, and the menu", async () => {
  const view = open();
  const events: Array<string> = [];
  for (const type of ["selectstart", "contextmenu", "selectionchange", "click"])
    listen(type, () => {
      events.push(type);
    });
  expect(view.longPressAt(70, 13)).toBe(true);
  await changes();
  expect(document.getSelection()?.toString()).toBe("beta");
  expect(events).toEqual(["selectstart", "contextmenu", "selectionchange"]);
  expect(view.textSelection()).toEqual({
    rects: [[68, 8, 40, 10, null]],
    handles: [
      [68, 8, 10],
      [108, 8, 10],
    ],
    menu: ["copy", "share", "selectAll"],
    text: "beta",
  });
});

it("offers the iOS edit menu on iOS", () => {
  const view = open();
  const host = nativeHost();
  if (host != null) host.platform = "ios";
  view.longPressAt(70, 13);
  expect(view.textSelection()?.menu).toEqual([
    "copy",
    "lookUp",
    "translate",
    "share",
  ]);
});

it("extends the selection by dragging a handle", () => {
  const view = open();
  view.longPressAt(70, 13);
  view.dragHandle("end", [
    { x: 108, y: 30 },
    { x: 140, y: 30 },
    { x: 172, y: 30 },
  ]);
  expect(document.getSelection()?.toString()).toBe("beta gamma");
  expect(view.textSelection()?.menu).not.toBeNull();
  view.dragHandle("start", [
    { x: 68, y: 30 },
    { x: 10, y: 30 },
  ]);
  expect(document.getSelection()?.toString()).toBe("alpha beta gamma");
});

it("hides the menu while a handle moves", () => {
  const view = open();
  view.longPressAt(70, 13);
  view.dragHandle("end", [{ x: 108, y: 30 }]);
  expect(view.textSelection()?.menu).toBeNull();
});

it("copies plain text and HTML and then clears the selection", () => {
  const view = open();
  view.longPressAt(70, 13);
  view.textMenu("copy");
  const copied = view.copied();
  expect(copied?.text).toBe("beta");
  expect(copied?.html).toMatch(/^<span style="[^"]+">beta<\/span>$/);
  expect(view.textSelection()).toBeNull();
});

it("lets a copy listener replace the copied data", () => {
  const view = open();
  listen("copy", (event) => {
    const clipboard = (event as ClipboardEvent).clipboardData;
    clipboard?.setData("text/plain", "custom");
    event.preventDefault();
  });
  view.longPressAt(70, 13);
  view.textMenu("copy");
  expect(view.copied()).toEqual({ text: "custom", html: "" });
});

it("selects everything from the menu", () => {
  const view = open();
  view.longPressAt(70, 13);
  view.textMenu("selectAll");
  expect(document.getSelection()?.toString()).toBe(
    "alpha beta gamma\n\nred text\n\nown menu\n\nhidden words here\n\nclicks 0",
  );
});

it("clears the handles on a tap and doesn't click after a long press", () => {
  const view = open();
  const counter = view.byText("clicks 0");
  const box = view.rect(counter);
  view.longPressAt(box.x + 2, box.y + 5);
  expect(view.text(counter)).toBe("clicks 0");
  view.tapAt(20, 13);
  expect(view.textSelection()).toBeNull();
  expect(document.getSelection()?.type).toBe("Caret");
});

it("leaves double and triple taps as taps", () => {
  const view = open();
  for (let count = 0; count < 3; count++) view.tapAt(70, 13);
  expect(document.getSelection()?.type).toBe("Caret");
  expect(view.textSelection()).toBeNull();
});

it("doesn't select user-select none text or text controls", () => {
  const view = open();
  expect(view.longPressAt(20, 33)).toBe(false);
  const field = view.byTag("input");
  const box = view.rect(field);
  expect(view.longPressAt(box.x + 5, box.y + 5)).toBe(false);
  expect(view.textSelection()).toBeNull();
});

it("selects even when the page cancels contextmenu", () => {
  const view = open();
  expect(view.longPressAt(30, 43)).toBe(true);
  expect(document.getSelection()?.toString()).toBe("own");
});

it("respects a canceled selectstart", () => {
  const view = open();
  listen("selectstart", (event) => {
    event.preventDefault();
  });
  expect(view.longPressAt(70, 13)).toBe(true);
  expect(document.getSelection()?.rangeCount).toBe(0);
});

it("draws a script selection without handles and with ::selection colors", () => {
  const view = open();
  const painted = view.byText("red text");
  const text = painted.firstChild;
  if (text == null) throw new Error("no text");
  document.getSelection()?.setBaseAndExtent(text, 0, text, 3);
  expect(view.textSelection()).toEqual({
    rects: [[8, 18, 30, 10, "rgb(255, 0, 0)"]],
    handles: null,
    menu: null,
    text: "",
  });
  document.getSelection()?.removeAllRanges();
  expect(view.textSelection()).toBeNull();
});

it("clips highlights to scroll containers", () => {
  const view = open();
  const hidden = view.byText("hidden words here");
  const box = view.rect(
    view.find((element) => element.className.includes("scroller")),
  );
  document.getSelection()?.selectAllChildren(hidden);
  const rects = view.textSelection()?.rects ?? [];
  expect(rects).toEqual([[8, box.y + 5, 170, 5, null]]);
});
