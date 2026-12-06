import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkAttribute,
  checkElement,
  checkValue,
} from "@sveltenative/core/dev";
import { elements, modifiers } from "@sveltenative/core/known";
import { registerClasses } from "@sveltenative/core/renderer";
import { byTestId, dispatch, mountComponent, settle } from "./bridge.ts";
import Drawing from "./components/Drawing.svelte";
import FontSize from "./components/FontSize.svelte";
import Labels from "./components/Labels.svelte";
import Located from "./components/Located.svelte";
import Lowered from "./components/Lowered.svelte";
import Typo from "./components/Typo.svelte";

function fontSizeMessage(element: string): string {
  return `<${element}> has both font and size, so it ignores font="headline" and uses a fixed-size system font that doesn't follow Dynamic Type. Remove one of them, or set fontname to scale a custom font relative to that text style.`;
}

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => warn.mockClear());

describe("development checks", () => {
  it("suggests the closest attribute for a misspelled one, once", async () => {
    const stop = mountComponent(Typo, { extra: { paddng: 8, weight: "bold" } });
    flushSync();
    await settle();
    const messages = warn.mock.calls.map(([message]: Array<unknown>) =>
      String(message),
    );
    expect(messages.toSorted((a, b) => a.localeCompare(b))).toEqual([
      `<p> doesn't have an attribute named "paddng". Did you mean "padding"?`,
      "There's no element named <pp>. Did you mean <p>? If <pp> is a native component, register it with SvelteView(components:).",
    ]);
    stop();
    checkAttribute("p", "paddng");
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("leaves known attributes, native components, and distant names alone", () => {
    checkAttribute("p", "weight");
    checkAttribute("button", "onclick");
    checkAttribute("input", "debounce");
    checkAttribute("input", "autocomplete");
    checkAttribute("mapview", "latitude");
    checkElement("mapview");
    checkElement("div");
    expect(warn).not.toHaveBeenCalled();
    checkAttribute("div", "zzzzzzzzzz");
    expect(warn).toHaveBeenCalledWith(
      `<div> doesn't have an attribute named "zzzzzzzzzz".`,
    );
  });

  it("gives a label's explicit and class-derived layout the same silent verdict", async () => {
    registerClasses({
      tokens: {
        "w-full": [{ order: 1, attrs: { boxstyle: [19, 1, 120] } }],
        "flex-1": [{ order: 2, attrs: { grow: true } }],
      },
      statics: {},
      breakpoints: [],
    });
    const stop = mountComponent(Labels);
    flushSync();
    await settle();
    stop();
    registerClasses({ tokens: {}, statics: {}, breakpoints: [] });
    checkAttribute("label", "width");
    checkAttribute("label", "for");
    expect(warn).not.toHaveBeenCalled();
    checkAttribute("label", "zzzzzzzzzz");
    expect(warn).toHaveBeenCalledWith(
      `<label> doesn't have an attribute named "zzzzzzzzzz".`,
    );
  });

  it("warns once when size replaces font on an element without fontname", async () => {
    const updated = mountComponent(FontSize);
    flushSync();
    await settle();
    expect(warn).not.toHaveBeenCalled();
    for (let tap = 0; tap < 2; tap++) {
      dispatch(byTestId("updated"), "tap");
      flushSync();
      await settle();
    }
    expect(warn.mock.calls).toEqual([[fontSizeMessage("div")]]);
    updated();
    for (const initial of [20, 24]) {
      const created = mountComponent(FontSize, { initial });
      flushSync();
      await settle();
      created();
    }
    expect(warn.mock.calls).toEqual([
      [fontSizeMessage("div")],
      [fontSizeMessage("p")],
    ]);
  });

  it("sends warnings to the native diagnostics channel when the host has one", () => {
    const native = vi.fn<(json: string) => void>();
    vi.stubGlobal("__nativeDiagnostic", native);
    try {
      checkAttribute("div", "qqqqqqqqqq");
      checkAttribute("div", "qqqqqqqqqq");
      checkElement("ph");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(warn).not.toHaveBeenCalled();
    expect(
      native.mock.calls.map(([json]): unknown => JSON.parse(json)),
    ).toEqual([
      {
        element: "div",
        attribute: "qqqqqqqqqq",
        message: `<div> doesn't have an attribute named "qqqqqqqqqq".`,
      },
      {
        element: "ph",
        message:
          "There's no element named <ph>. Did you mean <p>? If <ph> is a native component, register it with SvelteView(components:).",
      },
    ]);
  });

  it("names the source location of the element a warning is about", async () => {
    const native = vi.fn<(json: string) => void>();
    vi.stubGlobal("__nativeDiagnostic", native);
    try {
      const stop = mountComponent(Located, { extra: { colr: "red" } });
      flushSync();
      await settle();
      stop();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(
      native.mock.calls
        .map(([json]): unknown => JSON.parse(json))
        .toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    ).toEqual([
      {
        element: "p",
        attribute: "colr",
        location: "src/Located.svelte:6:3",
        message: `<p> doesn't have an attribute named "colr". Did you mean "color"?`,
      },
      {
        element: "pq",
        location: "src/Located.svelte:7:3",
        message:
          "There's no element named <pq>. Did you mean <p>? If <pq> is a native component, register it with SvelteView(components:).",
      },
    ]);
  });

  it("names the element the author wrote when a warning is about a lowered stack", async () => {
    const native = vi.fn<(json: string) => void>();
    vi.stubGlobal("__nativeDiagnostic", native);
    try {
      for (const [tag, source] of [
        ["sn:column", "article"],
        ["sn:row", "section"],
      ] as const) {
        const stop = mountComponent(Lowered, { tag, source });
        flushSync();
        await settle();
        stop();
      }
    } finally {
      vi.unstubAllGlobals();
    }
    const reports = native.mock.calls.map(([json]): unknown =>
      JSON.parse(json),
    );
    expect(reports).toEqual([
      {
        element: "article",
        attribute: "font",
        value: "headline",
        location: "src/Lowered.svelte:6:1",
        message: fontSizeMessage("article"),
      },
      {
        element: "section",
        attribute: "font",
        value: "headline",
        location: "src/Lowered.svelte:6:1",
        message: fontSizeMessage("section"),
      },
    ]);
    expect(JSON.stringify(reports)).not.toMatch(/sn:(column|row)/);
  });

  it("warns once about a string that isn't one of an attribute's values", async () => {
    const stop = mountComponent(Typo, { extra: { font: "headlin" } });
    flushSync();
    await settle();
    stop();
    checkValue("p", "font", "headlin");
    checkValue("div", "dir", "sideways");
    checkValue("p", "font", "headline");
    checkValue("p", "font", 17);
    checkValue("p", "ios:fixed-size", "");
    checkValue("div", "role", "headng");
    checkValue("p", "color", "chartreuse-ish");
    checkValue("div", "blendmode", "zzzz");
    checkValue("sn-bar", "alignment", "leading");
    checkValue("sn-bar", "alignment", "--");
    checkValue("sn-bar", "alignment", "firstTextBaselin");
    expect(
      warn.mock.calls
        .map(([message]: Array<unknown>) => String(message))
        .filter((message) => message.includes("isn't a value")),
    ).toEqual([
      `<p> font="headlin" isn't a value font accepts, so it has no effect. Did you mean "headline"?`,
      `<div> dir="sideways" isn't a value dir accepts, so it has no effect. Use "ltr" or "rtl".`,
      `<div> role="headng" isn't a value role accepts, so it has no effect. Did you mean "heading"?`,
      `<div> blendmode="zzzz" isn't a value blendmode accepts, so it has no effect. The reference in documentation/docs/98-reference lists the values it takes.`,
      `<sn-bar> alignment="--" isn't a value alignment accepts, so it has no effect. Use "center", "top", "bottom", "leading", "trailing", "listRowSeparatorLeading", "listRowSeparatorTrailing", "firstTextBaseline", or "lastTextBaseline".`,
      `<sn-bar> alignment="firstTextBaselin" isn't a value alignment accepts, so it has no effect. Did you mean "firstTextBaseline"?`,
    ]);
  });

  it("warns once about each part of a transition that isn't one", () => {
    checkValue("p", "transition", "scale foo");
    checkValue("p", "in", ["scale", "move-top"]);
    checkValue("p", "out", [{ move: "sideways" }, "opacity"]);
    checkValue("p", "transition", { fly: "top" });
    checkValue("p", "transition", [{ move: "top", push: "top" }]);
    checkValue("p", "transition", [{ move: "top" }, { push: "leading" }]);
    checkValue("p", "transition", [{ scale: 0.95 }, "opacity"]);
    checkValue("p", "transition", { scale: "small" });
    checkValue("p", "transition", "opacity");
    checkValue("p", "transition", "scale foo");
    const advice = `Use "opacity", "scale", "slide", "blur", "move", "push", { move: edge }, { push: edge }, or { scale: size }, where edge is "top", "bottom", "leading", or "trailing", and size is a number such as 0.95. To play parts together, pass an array such as ["scale", "opacity"].`;
    expect(
      warn.mock.calls
        .map(([message]: Array<unknown>) => String(message))
        .filter((message) => message.includes("isn't a transition")),
    ).toEqual(
      [
        `<p> transition has a part, "scale foo", that isn't a transition, so that part doesn't play.`,
        `<p> in has a part, "move-top", that isn't a transition, so that part doesn't play.`,
        `<p> out has a part, {"move":"sideways"}, that isn't a transition, so that part doesn't play.`,
        `<p> transition has a part, {"fly":"top"}, that isn't a transition, so that part doesn't play.`,
        `<p> transition has a part, {"move":"top","push":"top"}, that isn't a transition, so that part doesn't play.`,
        `<p> transition has a part, {"scale":"small"}, that isn't a transition, so that part doesn't play.`,
      ].map((problem) => `${problem} ${advice}`),
    );
  });

  it("knows every element and modifier in elements.ts", () => {
    expect(modifiers.has("padding")).toBe(true);
    expect(modifiers.has("onclick")).toBe(true);
    expect(elements.button).toContain("type");
    expect(Object.keys(elements).length).toBeGreaterThan(60);
  });

  it("warns once about an app svg with role img and no name", async () => {
    const message = `<svg> has role="img" but no name, so VoiceOver skips it. Add an aria-label, an aria-labelledby, or a <title> child so it reads as an image, or remove role="img" if the drawing is decorative.`;
    const cases: Array<[string, Record<string, unknown>]> = [
      ["src/Icon.svelte:3:1", {}],
      ["src/Icon.svelte:3:1", {}],
      ["node_modules/lib/Icon.svelte:1:1", {}],
      ["src/Labeled.svelte:3:1", { label: "Chart" }],
      ["src/Related.svelte:3:1", { labelledby: "heading" }],
      ["src/Titled.svelte:3:1", { titled: true }],
    ];
    for (const [location, props] of cases) {
      const stop = mountComponent(Drawing, { location, ...props });
      flushSync();
      await settle();
      stop();
    }
    expect(warn.mock.calls).toEqual([[message]]);
  });

  it("warns once about an app svg that handles input and has no name", async () => {
    const message = `<svg> handles user input but has no name, so VoiceOver announces it without saying what it does. Add an aria-label, an aria-labelledby, or a <title> child.`;
    const cases: Array<[string, Record<string, unknown>]> = [
      ["src/Chart.svelte:3:1", { clickable: true }],
      ["src/Chart.svelte:3:1", { clickable: true }],
      ["src/Toggle.svelte:3:1", { role: "button" }],
      ["src/Actions.svelte:3:1", { actionable: true }],
      ["src/NamedActions.svelte:3:1", { actionable: true, label: "Chart" }],
      ["node_modules/lib/Chart.svelte:1:1", { clickable: true }],
      ["src/Named.svelte:3:1", { clickable: true, label: "Chart" }],
      ["src/Heading.svelte:3:1", { role: "heading" }],
    ];
    for (const [location, props] of cases) {
      const stop = mountComponent(Drawing, { location, ...props });
      flushSync();
      await settle();
      stop();
    }
    expect(warn.mock.calls).toEqual([[message], [message], [message]]);
  });
});
