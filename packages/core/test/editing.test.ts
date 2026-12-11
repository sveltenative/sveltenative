import { chromium } from "playwright-core";
import { afterAll, describe, expect, inject, it } from "vitest";
import { installWindow } from "#dom/window";
import { nativeHost } from "#renderer";
import { render } from "@sveltenative/core/headless";
import type { EditCase } from "./fixtures/editing-probes.ts";
import Counter from "./fixtures/Counter.svelte";
import { editContent, editControl } from "./fixtures/editing-probes.ts";

const { context: PHONE, meta: PHONE_META } = inject("phone");

render(Counter);
const host = nativeHost();
if (host == null) throw new Error("the headless host is not connected");
const ORIGIN = "http://app.test/";
host.url = ORIGIN;
installWindow();

const browser = await chromium.connect(inject("chromium"));
const page = await browser.newPage(PHONE);
await page.route(`${ORIGIN}**`, async (route) =>
  route.fulfill({
    body: `<!doctype html><html><head>${PHONE_META}</head><body></body></html>`,
    contentType: "text/html",
  }),
);
await page.goto(ORIGIN);

afterAll(async () => {
  await browser.close();
});

const CONTENT: Array<EditCase> = [
  ["insertText", "xy", "hel[]lo"],
  ["insertText", "xy", "he[llo w]orld"],
  ["insertText", " ", "foo[]"],
  ["insertText", "x", "foo[bar<b>baz]qux</b>"],
  ["delete", "", "foo[]bar"],
  ["delete", "", "[]foo"],
  ["delete", "", "<p>foo</p><p>[]bar</p>"],
  ["delete", "", "foo<br>[]bar"],
  ["delete", "", "fo[o<b>b]ar</b>"],
  ["forwardDelete", "", "foo[]bar"],
  ["forwardDelete", "", "foo[]"],
  ["forwardDelete", "", "<p>foo[]</p><p>bar</p>"],
  ["insertLineBreak", "", "foo[]"],
  ["insertLineBreak", "", "[]foo"],
  ["insertLineBreak", "", "<p>foo[]bar</p>"],
  ["insertParagraph", "", "hel[]lo"],
  ["insertParagraph", "", "foo[]"],
  ["insertParagraph", "", "[]foo"],
  ["insertParagraph", "", "<p>foo[]bar</p>"],
  ["insertParagraph", "", "<p>foo[]</p>"],
  ["insertParagraph", "", "<div>fo[o</div><div>b]ar</div>"],
  ["insertHTML", "<i>x</i>", "foo[]bar"],
  ["insertHTML", "x", "foo[bar]baz"],
  ["bold", "", "foo[bar]baz"],
  ["bold", "", "<b>foo[bar]baz</b>"],
  ["bold", "", "<b>[foo]</b>"],
  ["bold", "", "foo[]bar"],
  ["bold", "", "fo[o<i>b]ar</i>"],
  ["italic", "", "foo[bar]baz"],
  ["underline", "", "foo[bar]baz"],
  ["strikethrough", "", "foo[bar]baz"],
  ["subscript", "", "foo[bar]baz"],
  ["superscript", "", "foo[bar]baz"],
  ["createLink", "http://a.test/", "foo[bar]baz"],
  ["unlink", "", '<a href="x">foo[bar]baz</a>'],
  ["insertImage", "http://a.test/i.png", "foo[]bar"],
  ["insertHorizontalRule", "", "foo[]bar"],
  ["transpose", "", "ab[]cd"],
  ["unselect", "", "foo[]bar"],
];

const CONTROLS: Array<EditCase> = [];
for (const tag of ["input", "textarea"])
  for (const text of ["hel[]lo world", "he[llo w]orld", "[]hello", "hello[]"])
    for (const [command, value] of [
      ["insertText", "xy"],
      ["insertHTML", "<b>x</b>y"],
      ["delete", ""],
      ["forwardDelete", ""],
      ["insertLineBreak", ""],
      ["insertParagraph", ""],
      ["cut", ""],
      ["selectAll", ""],
      ["transpose", ""],
      ["unselect", ""],
    ] as const)
      CONTROLS.push([command, value, `${tag}:${text}`]);

describe("execCommand in contenteditable matches Chromium", () => {
  for (const sample of CONTENT)
    it(`${sample[0]} ${sample[2]}`, async () => {
      const expected = await page.evaluate(editContent, sample);
      expect(editContent(sample)).toEqual(expected);
    });
});

describe("execCommand in text controls matches Chromium", () => {
  for (const sample of CONTROLS)
    it(`${sample[0]} ${sample[2]}`, async () => {
      const expected = await page.evaluate(editControl, sample);
      expect(editControl(sample)).toEqual(expected);
    });
});
