import { expect, it } from "vitest";
import { dom, internals, nodeIdOf } from "#headless-internals";
import { document, flush } from "#renderer";
import { pickerLabel } from "#temporal";
import { resetActivation } from "#web/events";
import { render } from "@sveltenative/core/headless";
import Counter from "./fixtures/Counter.svelte";
import Pickers from "./fixtures/Pickers.svelte";

function shown(label: string): string {
  return label
    .split("\u{1F}")
    .map((segment) =>
      segment.startsWith("\u{1E}")
        ? (segment.split("\u{1E}", 2)[1] ?? "")
        : segment,
    )
    .join("");
}

it("labels temporal inputs with Chromium's en-US fields", () => {
  const none = new Map<string, string>();
  const cases: Array<[string, string, string]> = [
    ["date", "2026-12-10", "12/10/2026"],
    ["date", "", "mm/dd/yyyy"],
    ["time", "09:30", "09:30 AM"],
    ["time", "21:05:07", "09:05:07 PM"],
    ["time", "", "--:-- --"],
    ["datetime-local", "2026-12-10T09:30", "12/10/2026, 09:30 AM"],
    ["month", "2026-12", "December 2026"],
    ["month", "", "--------- ----"],
    ["week", "2026-W50", "Week 50, 2026"],
    ["week", "", "Week --, ----"],
  ];
  for (const [type, value, text] of cases)
    expect(shown(pickerLabel(type, value, none))).toBe(text);
  expect(shown(pickerLabel("time", "", new Map([["step", "0.5"]])))).toBe(
    "--:--:--.--- --",
  );
  expect(pickerLabel("date", "", none)).toContain(
    "\u{1E}yyyy\u{1E}yyyy\u{1E}275760",
  );
  expect(pickerLabel("date", "", new Map([["max", "2030-12-31"]]))).toContain(
    "\u{1E}yyyy\u{1E}yyyy\u{1E}2030",
  );
});

it("takes a textarea's default value from its child text", async () => {
  const app = render(Pickers);
  const { core } = internals(app);
  const area = (id: string): number => {
    const found = document.querySelector(`#${id}`);
    return found == null ? -1 : nodeIdOf(found);
  };
  expect(core.attribute(area("static"), "value")).toBe("multi\nline");
  expect(core.attribute(area("dynamic"), "value")).toBe("first");
  const edit = document.querySelector("button");
  if (edit == null) throw new Error("no button");
  app.tap(dom(edit));
  flush();
  expect(core.attribute(area("dynamic"), "value")).toBe("second");
  await app.destroy();
});

it("asks the native picker and applies its choice like Chromium", async () => {
  const app = render(Counter);
  const web = internals(app).web;
  const input = document.createElement("input");
  input.type = "date";
  input.value = "2026-12-10";
  input.setAttribute("min", "2026-01-01");
  document.body.append(input);
  const events: Array<string> = [];
  for (const type of ["input", "change"])
    input.addEventListener(type, () => {
      events.push(type);
    });
  resetActivation();
  expect(() => {
    input.showPicker();
  }).toThrow("HTMLInputElement::showPicker() requires user activation.");
  app.tap(dom(input));
  expect(web.picker).toEqual({
    id: nodeIdOf(input),
    type: "date",
    value: "2026-12-10",
    min: "2026-01-01",
    max: "",
    step: "",
  });
  web.choosePicked("2026-12-25");
  expect(events).toEqual(["input", "change"]);
  expect(input.value).toBe("2026-12-25");
  app.tap(dom(input));
  web.choosePicked(null);
  expect(events).toEqual(["input", "change"]);
  input.disabled = true;
  expect(() => {
    input.showPicker();
  }).toThrow(
    "HTMLInputElement::showPicker() cannot be used on immutable controls.",
  );
  app.tap(dom(input));
  expect(web.picker).toBeNull();
  input.remove();
  await app.destroy();
});
