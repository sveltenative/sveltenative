import { chromium } from "playwright-core";
import { afterAll, expect, inject, it } from "vitest";
import { installWindow } from "#dom/window";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";

const { context: PHONE, meta: PHONE_META } = inject("phone");

const app = render(Counter);
installWindow();

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage(PHONE);
await page.setContent(
  `<!doctype html><html><head>${PHONE_META}</head><body></body></html>`,
);

afterAll(async () => {
  await browser.close();
  await app.destroy();
});

type Case = {
  name: string;
  focus: string | null;
  key: "Enter" | " " | "Tab";
  cancel?: string;
};

const CASES: Array<Case> = [
  { name: "Enter on a button", focus: "button", key: "Enter" },
  { name: "Space on a button", focus: "button", key: " " },
  { name: "Enter on a submit button", focus: "submit", key: "Enter" },
  { name: "Enter on a checkbox", focus: "check", key: "Enter" },
  { name: "Space on a checkbox", focus: "check", key: " " },
  { name: "Space on an unchecked radio", focus: "first", key: " " },
  { name: "Space on a checked radio", focus: "second", key: " " },
  { name: "Enter on a link", focus: "link", key: "Enter" },
  { name: "Space on a link", focus: "link", key: " " },
  { name: "Enter on a summary", focus: "summary", key: "Enter" },
  { name: "Space on a summary", focus: "summary", key: " " },
  { name: "Space on a focusable div", focus: "plain", key: " " },
  { name: "Space with nothing focused", focus: null, key: " " },
  { name: "Space inside a scroller", focus: "inner", key: " " },
  { name: "Enter on a focusable div", focus: "plain", key: "Enter" },
  {
    name: "Space after a canceled keydown",
    focus: "button",
    key: " ",
    cancel: "keydown",
  },
  {
    name: "Enter after a canceled keydown",
    focus: "button",
    key: "Enter",
    cancel: "keydown",
  },
  {
    name: "Enter after a canceled keypress",
    focus: "button",
    key: "Enter",
    cancel: "keypress",
  },
  {
    name: "Space after a canceled keypress",
    focus: "button",
    key: " ",
    cancel: "keypress",
  },
  {
    name: "Space after a canceled keyup",
    focus: "button",
    key: " ",
    cancel: "keyup",
  },
  {
    name: "Space on a focusable div after a canceled keypress",
    focus: "plain",
    key: " ",
    cancel: "keypress",
  },
  { name: "Tab from a button", focus: "button", key: "Tab" },
  { name: "Enter in a text field", focus: "text", key: "Enter" },
  {
    name: "Enter in a text field after a canceled keypress",
    focus: "text",
    key: "Enter",
    cancel: "keypress",
  },
];

function setup(focus: string | null, cancel: string | null): void {
  document.querySelector("#keys")?.remove();
  const root = document.createElement("div");
  root.id = "keys";
  root.innerHTML =
    '<form class="form"><input class="text"><button type="button" class="button">B</button><input type="checkbox" class="check"><input type="radio" name="r" class="first"><input type="radio" name="r" class="second" checked><button class="submit">S</button><a href="#top" class="link">L</a><details class="details"><summary class="summary">S</summary>x</details><div class="plain" tabindex="0">P</div></form><div class="box" style="height: 200px; overflow: auto"><div class="inner" tabindex="0" style="height: 1000px">I</div></div><div style="height: 3000px"></div>';
  document.body.append(root);
  const log: Array<Array<unknown>> = [];
  Reflect.set(globalThis, "keyLog", log);
  for (const type of [
    "keydown",
    "keypress",
    "keyup",
    "click",
    "submit",
    "input",
    "change",
  ]) {
    root.addEventListener(
      type,
      (event) => {
        const target = event.target as HTMLElement;
        const key = Reflect.get(event, "key") as string | undefined;
        if (key != null && !["Enter", " ", "Tab"].includes(key)) return;
        log.push(
          event instanceof KeyboardEvent
            ? [
                type,
                key,
                event.code,
                Reflect.get(event, "keyCode"),
                Reflect.get(event, "charCode"),
                target.className,
              ]
            : [
                type,
                target.className,
                type === "click" ? Reflect.get(event, "detail") : null,
              ],
        );
        if (type === "submit" || (type === "click" && target.tagName === "A"))
          event.preventDefault();
        if (type === cancel) event.preventDefault();
      },
      { capture: true },
    );
  }
  window.scrollTo(0, 0);
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
  if (focus != null) root.querySelector<HTMLElement>(`.${focus}`)?.focus();
}

function outcome(): Array<unknown> {
  const isChecked = (name: string): boolean =>
    document.querySelector<HTMLInputElement>(`#keys .${name}`)?.checked ===
    true;
  return [
    Reflect.get(globalThis, "keyLog"),
    isChecked("check"),
    isChecked("first"),
    isChecked("second"),
    document.querySelector<HTMLDetailsElement>("#keys .details")?.open,
    Math.round(window.scrollY),
    document.querySelector<HTMLElement>("#keys .box")?.scrollTop,
    (document.activeElement as HTMLElement | null)?.className ?? null,
  ];
}

const PLAYWRIGHT_KEYS = { Enter: "Enter", " ": "Space", Tab: "Tab" };

for (const { name, focus, key, cancel } of CASES) {
  it(`${name} matches Chromium`, async () => {
    await page.evaluate(
      `(${setup.toString()})(${JSON.stringify(focus)}, ${JSON.stringify(cancel ?? null)})`,
    );
    await page.keyboard.press(PLAYWRIGHT_KEYS[key]);
    await page.waitForFunction(
      `new Promise((done) => { let last = ""; const tick = () => { const now = scrollY + ":" + document.querySelector("#keys .box").scrollTop; if (now === last) done(true); else { last = now; setTimeout(tick, 150); } }; tick(); })`,
    );
    const expected: unknown = await page.evaluate(`(${outcome.toString()})()`);
    setup(focus, cancel ?? null);
    const field = document.querySelector("#keys .text");
    if (focus === "text" && field != null) app.press(field, key);
    else app.hardwareKey(key);
    expect(outcome()).toEqual(expected);
  });
}

function focusScroll(): Array<Array<number>> | null {
  document.querySelector("#focus-scroll")?.remove();
  const root = document.createElement("div");
  root.id = "focus-scroll";
  const block = "display:block;height:20px;padding:0;border:0";
  root.innerHTML = `<div style="height:3000px"></div><button class="far" style="${block}">far</button><div style="height:3000px"></div><div class="box" style="height:100px;overflow:auto"><div style="height:500px"></div><button class="inner" style="${block}">inner</button><div style="height:500px"></div></div><div style="height:3000px"></div>`;
  document.body.append(root);
  const far = root.querySelector<HTMLElement>(".far");
  const box = root.querySelector<HTMLElement>(".box");
  const inner = root.querySelector<HTMLElement>(".inner");
  if (far == null || box == null || inner == null) return null;
  scrollTo(0, 0);
  const base = root.getBoundingClientRect().top;
  scrollTo(0, base);
  const read = (): Array<number> => [
    Math.round(scrollY - base),
    Math.round(far.getBoundingClientRect().top),
    Math.round(box.scrollTop),
  ];
  const out: Array<Array<number>> = [];
  far.focus({ preventScroll: true });
  out.push(read());
  far.focus();
  out.push(read());
  scrollBy(0, 40);
  far.blur();
  far.focus();
  out.push(read());
  scrollBy(0, far.getBoundingClientRect().top - innerHeight + 10);
  far.blur();
  far.focus();
  out.push(read());
  scrollTo(0, base);
  box.scrollTop = 0;
  inner.focus();
  out.push(read());
  inner.blur();
  box.scrollTop = 0;
  inner.focus({ preventScroll: true });
  out.push(read());
  root.remove();
  scrollTo(0, 0);
  return out;
}

it("focus() scrolls the focused element into view like Chromium", async () => {
  const expected: unknown = await page.evaluate(
    `(${focusScroll.toString()})()`,
  );
  expect(focusScroll()).toEqual(expected);
});
