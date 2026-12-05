import type { SvelteHTMLElements } from "svelte/elements";
import { describe, expectTypeOf, it } from "vitest";
import type {
  DetailHandler,
  MarkupElements,
  NativeElement,
  NativeElements,
  ScrollGeometry,
} from "@sveltenative/core/elements";
import type { WEIGHTS } from "@sveltenative/core/tailwind/utilities";
import { platform } from "@sveltenative/core/platform";

type Txt = MarkupElements["p"];
type CheckboxInput = Extract<NativeElements["input"], { type: "checkbox" }>;
type RangeInput = Extract<NativeElements["input"], { type: "range" }>;
type TextInput = Extract<
  NativeElements["input"],
  { type?: "text" | "email" | "search" | "tel" | "url" }
>;

describe("the element map", () => {
  it("gives Svelte and svelte-check the same native elements", () => {
    expectTypeOf<SvelteHTMLElements["sn-stack"]>().toEqualTypeOf<
      NativeElements["sn-stack"]
    >();
    expectTypeOf<svelteNative.IntrinsicElements>().toExtend<
      NativeElements & MarkupElements
    >();
  });

  it("types the sectioning elements as the same box as div", () => {
    expectTypeOf<
      NativeElements[
        | "section"
        | "header"
        | "footer"
        | "nav"
        | "main"
        | "article"
        | "aside"]
    >().toEqualTypeOf<NativeElements["div"]>();
  });

  it("types each markup element by what the host draws", () => {
    expectTypeOf<MarkupElements["br"]>().toEqualTypeOf<Record<string, never>>();
    expectTypeOf<MarkupElements["a"]["href"]>().toEqualTypeOf<
      string | undefined
    >();
    expectTypeOf<MarkupElements["img"]["alt"]>().toEqualTypeOf<
      string | undefined
    >();
  });
});

describe("the attribute map", () => {
  it("lists every value of the enum attributes", () => {
    expectTypeOf<Txt["weight"]>().toEqualTypeOf<
      | "ultraLight"
      | "thin"
      | "light"
      | "regular"
      | "medium"
      | "semibold"
      | "bold"
      | "heavy"
      | "black"
      | undefined
    >();
    expectTypeOf<Txt["design"]>().toEqualTypeOf<
      "default" | "rounded" | "serif" | "monospaced" | undefined
    >();
    expectTypeOf<Txt["textcase"]>().toEqualTypeOf<
      "uppercase" | "lowercase" | "capitalize" | "none" | undefined
    >();
    expectTypeOf<Txt["alignment"]>().toEqualTypeOf<
      "leading" | "center" | "trailing" | undefined
    >();
    expectTypeOf<Txt["ios:control-size"]>().toEqualTypeOf<
      "mini" | "small" | "regular" | "large" | "extraLarge" | undefined
    >();
    expectTypeOf<Txt["ios:image-scale"]>().toEqualTypeOf<
      "small" | "medium" | "large" | undefined
    >();
    expectTypeOf<MarkupElements["img"]["fit"]>().toEqualTypeOf<
      "fit" | "fill" | "stretch" | "tile" | undefined
    >();
  });

  it("types handlers by their event and binds by their attribute", () => {
    expectTypeOf<
      Parameters<
        NonNullable<CheckboxInput["onchange"]>
      >[0]["currentTarget"]["checked"]
    >().toEqualTypeOf<boolean>();
    expectTypeOf<
      Parameters<NonNullable<TextInput["oninput"]>>[0]
    >().toExtend<InputEvent>();
    expectTypeOf<
      Parameters<NonNullable<TextInput["oninput"]>>[0]["currentTarget"]["value"]
    >().toEqualTypeOf<string>();
    type Submit = Parameters<
      NonNullable<NativeElements["form"]["onsubmit"]>
    >[0];
    expectTypeOf<Submit["currentTarget"]>().toExtend<HTMLFormElement>();
    const form = {} as Submit["currentTarget"];
    expectTypeOf(form.elements.namedItem("name")).toExtend<{
      readonly value: string | number;
    } | null>();
    expectTypeOf(new FormData(form)).toEqualTypeOf<FormData>();
    expectTypeOf<CheckboxInput["bind:checked"]>().toEqualTypeOf<
      boolean | undefined
    >();
    expectTypeOf<RangeInput["bind:value"]>().toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf<NativeElements["sn-stack"]["bind:path"]>().toEqualTypeOf<
      Array<string | number> | undefined
    >();
  });

  it("names a label's icon the way an sn-icon names one", () => {
    expectTypeOf<NativeElements["sn-label"]["icon"]>().toEqualTypeOf<
      NativeElements["sn-icon"]["name"]
    >();
    expectTypeOf<NativeElements["sn-label"]>().not.toHaveProperty("symbol");
    expectTypeOf<NativeElements>().not.toHaveProperty("icon");
  });

  it("rejects misspelled values, unknown attributes, and wrong handlers", () => {
    // @ts-expect-error the design is monospaced, as in SwiftUI
    expectTypeOf<Txt>().toExtend<{ design: "monospace" }>();
    // @ts-expect-error bolder is a CSS keyword, not a SwiftUI weight
    expectTypeOf<Txt>().toExtend<{ weight: "bolder" }>();
    expectTypeOf<Txt>().not.toHaveProperty("fontweight");
    expectTypeOf<{
      onchange: (checked: string) => void;
    }>().not.toExtend<CheckboxInput>();
  });
});

describe("NativeElement", () => {
  type Rating = NativeElement<
    { value?: number; color?: number },
    { valuechange: number; commit: string }
  >;

  it("adds an on handler for each event and a bind for each change event", () => {
    expectTypeOf<Rating["onvaluechange"]>().toEqualTypeOf<
      DetailHandler<number> | undefined
    >();
    expectTypeOf<Rating["oncommit"]>().toEqualTypeOf<
      DetailHandler<string> | undefined
    >();
    expectTypeOf<Rating["bind:value"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Rating>().not.toHaveProperty("bind:commit");
  });

  it("replaces a built-in modifier with the component's own attribute", () => {
    expectTypeOf<Rating["color"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Rating["weight"]>().toEqualTypeOf<Txt["weight"]>();
  });
});

describe("the platform constant", () => {
  it("is one of the build targets and narrows like any union", () => {
    expectTypeOf(platform).toEqualTypeOf<"ios" | "android" | "web">();
    if (platform === "android")
      expectTypeOf(platform).toEqualTypeOf<"android">();
    else expectTypeOf(platform).toEqualTypeOf<"ios" | "web">();
    if (platform !== "web")
      expectTypeOf(platform).toEqualTypeOf<"ios" | "android">();
  });
});

describe("the Tailwind tables", () => {
  it("map font weights onto the weight attribute", () => {
    expectTypeOf<(typeof WEIGHTS)[string]>().toEqualTypeOf<
      NonNullable<Txt["weight"]>
    >();
  });
});

export const text: MarkupElements["p"] = { balanced: true };
// @ts-expect-error balanced balances the lines of text and does nothing on a box
export const stack: SvelteHTMLElements["div"] = { balanced: true };
// @ts-expect-error sn:column is the lowering pass's stack node, which apps don't write
export const column: svelteNative.IntrinsicElements["sn:column"] = {};
// @ts-expect-error sn:row is the lowering pass's stack node, which apps don't write
export const lowered: svelteNative.IntrinsicElements["sn:row"] = {};
// @ts-expect-error sn:shape is the lowering pass's shape node, which apps don't write
export const loweredShape: svelteNative.IntrinsicElements["sn:shape"] = {};
// @ts-expect-error vstack was replaced by a div with flex classes
export const removed: svelteNative.IntrinsicElements["vstack"] = {};
export const box: SvelteHTMLElements["div"] = { class: "flex gap-2" };
// @ts-expect-error a CSS box reads its layout from classes and style, not from a direction
export const row: SvelteHTMLElements["div"] = { direction: "vertical" };
// @ts-expect-error roundedrectangle was replaced by a div with rounded classes
export const shape: svelteNative.IntrinsicElements["roundedrectangle"] = {};
export const anyColorGradient: NativeElements["div"] = {
  background: "#ff3e00.gradient",
};
export const radial: NativeElements["div"] = {
  // @ts-expect-error a radial gradient needs endRadius, because it doesn't scale to the frame
  background: { radial: ["red", "blue"] },
};
export const impact: MarkupElements["p"] = {
  // @ts-expect-error the object form of ios:sensory-feedback is always an impact
  "ios:sensory-feedback": { type: "impact" },
};
// @ts-expect-error shadow takes a radius or an object, so write { color: "red" }
export const shadowColor: MarkupElements["p"] = { shadow: "red" };
// @ts-expect-error smooth was the same curve as spring
export const smooth: MarkupElements["p"] = { animation: "smooth" };
export const notAColor: NativeElements["input"] = {
  type: "color",
  // @ts-expect-error a color input's value is a color
  value: "notacolor",
};
export const pickedColor: NativeElements["input"] = {
  type: "color",
  value: "#FF9500",
};
// @ts-expect-error a transition string is one part; pass an array to combine parts
export const spaced: MarkupElements["p"] = { transition: "scale foo" };
// @ts-expect-error a move takes its edge as an object, { move: "top" }
export const kebab: MarkupElements["p"] = { transition: "move-top" };
// @ts-expect-error opacity is the one name for a fade
export const fade: MarkupElements["p"] = { transition: "fade" };
export const combined: MarkupElements["p"] = {
  transition: [{ move: "top" }, "opacity"],
  in: { push: "leading" },
  out: "scale",
};
export const scrollTransition: NativeElements["div"] = {
  scrolltransition: { opacity: [0, 1], y: [-20, 0, 40], threshold: 0.5 },
};
export const unknownScrollEffect: NativeElements["div"] = {
  // @ts-expect-error scrolltransition takes only the effects that Swift draws on each frame
  scrolltransition: { hue: [0, 1] },
};

describe("native element events", () => {
  type Detail<Handler> =
    NonNullable<Handler> extends (event: infer Received) => unknown
      ? Received extends { detail: infer Value }
        ? Value
        : never
      : never;

  it("narrows each handler's detail to the value its event carries", () => {
    expectTypeOf<
      Detail<NativeElements["div"]["onscroll"]>
    >().toEqualTypeOf<ScrollGeometry>();
    expectTypeOf<
      Detail<NativeElements["sn-stack"]["onpop"]>
    >().toEqualTypeOf<number>();
  });
});
