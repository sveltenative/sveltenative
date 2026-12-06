export type LayoutNode = {
  tag?:
    | "div"
    | "p"
    | "h1"
    | "h2"
    | "h3"
    | "h4"
    | "h5"
    | "h6"
    | "img"
    | "section"
    | "header"
    | "footer"
    | "nav"
    | "main"
    | "article"
    | "aside"
    | "#text"
    | "span"
    | "strong"
    | "a";
  classes?: string;
  style?: string;
  text?: string;
  src?: string;
  isInked?: boolean;
  isMarkdown?: boolean;
  attributes?: Record<string, unknown>;
  equivalent?: string;
  children?: Array<LayoutNode>;
};

export type LayoutFixture = {
  name: string;
  category: string;
  width: number;
  height?: number;
  isRightToLeft?: boolean;
  isLowered?: boolean;
  css?: string;
  twin?: string;
  root: LayoutNode;
};

const box = (classes: string, children?: Array<LayoutNode>): LayoutNode => ({
  classes,
  children,
});

const text = (value: string, classes = ""): LayoutNode => ({
  tag: "p",
  classes,
  text: value,
});

const words = "aa bbb c dddd ee fff gggg hh";

const raw = (value: string): LayoutNode => ({ tag: "#text", text: value });

const inline = (tag: "span" | "strong" | "a", value: string): LayoutNode => ({
  tag,
  text: value,
});

const native = (
  node: LayoutNode,
  attributes: Record<string, unknown>,
  equivalent: string,
): LayoutNode => ({ ...node, attributes, equivalent });

const heading = (
  tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6",
  value: string,
  equivalent: string,
): LayoutNode => ({ tag, text: value, equivalent });

const image = (classes: string): LayoutNode => ({
  tag: "img",
  classes,
  src: "layout-image.png",
});

const inked = (node: LayoutNode): LayoutNode => ({ ...node, isInked: true });

const styled = (style: string, children?: Array<LayoutNode>): LayoutNode => ({
  style,
  children,
});

const nestedColumns = {
  outer: "display: flex; flex-direction: column; gap: 16px",
  inner: "display: flex; flex-direction: column; gap: 4px; padding: 8px",
};

const pageColumns = {
  root: "padding: 4px",
  page: "display: flex; flex-direction: column; align-items: flex-start; gap: 12px; width: fit-content; padding: 16px",
  entry:
    "display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: fit-content",
  meta: "display: flex; align-items: center; gap: 6px; width: fit-content",
  centered:
    "display: flex; flex-direction: column; align-items: center; gap: 4px; width: fit-content",
};

const stylesheet = (rules: Record<string, string>): string =>
  Object.entries(rules)
    .map(([name, declarations]) => `.${name} { ${declarations}; }`)
    .join("\n");

const nestedColumnsOf = (
  node: (
    name: keyof typeof nestedColumns,
    children?: Array<LayoutNode>,
  ) => LayoutNode,
): LayoutNode =>
  node("outer", [node("inner", [box("h-5"), box("h-5 w-10")]), box("h-8")]);

const pageColumnsOf = (
  node: (
    name: keyof typeof pageColumns,
    children?: Array<LayoutNode>,
  ) => LayoutNode,
): LayoutNode =>
  node("root", [
    node("page", [
      text("aa"),
      node("entry", [
        text("bbb"),
        text(`${words} cc`),
        node("meta", [text("dddd ee")]),
      ]),
      node("centered", [text("c"), text("dd ee")]),
    ]),
  ]);

const tagged = (
  tag: NonNullable<LayoutNode["tag"]>,
  classes: string,
  children?: Array<LayoutNode>,
): LayoutNode => ({ tag, classes, children });

const authored: Array<LayoutFixture> = [
  {
    name: "block children stack and stretch",
    category: "block",
    width: 300,
    root: box("p-2", [box("h-5"), text(words), box("h-5 w-20")]),
  },
  {
    name: "block margins and auto margins",
    category: "margins",
    width: 300,
    root: box("p-1", [
      box("h-5 mt-3 mb-2 ml-4"),
      box("h-5 w-20 mx-auto"),
      box("h-5 w-20 ml-auto"),
    ]),
  },
  {
    name: "flex row with a growing child",
    category: "flex",
    width: 300,
    root: box("flex gap-2 p-2", [
      box("h-10 w-12"),
      box("h-10 flex-1"),
      box("h-10 w-8"),
    ]),
  },
  {
    name: "flex row pushed apart by an empty growing div",
    category: "flex",
    width: 300,
    root: box("flex items-center p-2", [
      text("Total"),
      box("flex-1"),
      text("$42.00"),
    ]),
  },
  {
    name: "flex row shares space by grow factors",
    category: "flex",
    width: 300,
    root: box("flex", [box("h-5 grow"), box("h-5 grow-[3]"), box("h-5 w-10")]),
  },
  {
    name: "flex factors below one leave space",
    category: "flex",
    width: 300,
    root: box("flex", [
      box("h-5 basis-0 grow-[0.25]"),
      box("h-5 basis-0 grow-[0.25]"),
    ]),
  },
  {
    name: "flex shrink with wrapping text",
    category: "text",
    width: 120,
    root: box("flex gap-2", [text(words), box("h-5 w-10 shrink-0")]),
  },
  {
    name: "text height follows width",
    category: "text",
    width: 90,
    root: box("", [text(words), text("a b", "w-fit")]),
  },
  {
    name: "content-sized nested containers",
    category: "content",
    width: 300,
    root: box("flex items-start", [
      box("flex flex-col gap-1 p-1", [box("h-4 w-10"), box("h-4 w-16")]),
      box("w-fit p-2", [text("abc")]),
    ]),
  },
  {
    name: "column with justify and align",
    category: "flex",
    width: 200,
    height: 200,
    root: box("flex h-40 flex-col items-center justify-between", [
      box("h-5 w-10"),
      box("h-5 w-20"),
      box("h-5 self-stretch"),
    ]),
  },
  {
    name: "row with space-evenly and centered items",
    category: "flex",
    width: 300,
    root: box("flex h-20 items-center justify-evenly", [
      box("h-5 w-10"),
      box("h-10 w-10"),
      box("h-15 w-10"),
    ]),
  },
  {
    name: "wrapping row with row gaps",
    category: "flex",
    width: 130,
    root: box("flex flex-wrap gap-x-2 gap-y-3", [
      box("h-5 w-10"),
      box("h-5 w-10"),
      box("h-5 w-10"),
      box("h-5 w-10"),
    ]),
  },
  {
    name: "order and reversed rows",
    category: "flex",
    width: 300,
    root: box("flex flex-row-reverse", [
      box("h-5 w-10 order-2"),
      box("h-5 w-12"),
      box("h-5 w-14 order-first"),
    ]),
  },
  {
    name: "min and max sizes clamp stretching and growth",
    category: "sizes",
    width: 300,
    root: box("flex h-20", [
      box("max-h-10 w-10"),
      box("min-w-30 grow basis-0"),
      box("max-w-15 grow basis-0"),
    ]),
  },
  {
    name: "percentage sizes and aspect ratio",
    category: "sizes",
    width: 300,
    root: box("", [
      box("h-5 w-1/2"),
      box("aspect-video w-1/3"),
      box("aspect-square w-10"),
    ]),
  },
  {
    name: "padding and borders take space",
    category: "box",
    width: 300,
    root: box("flex border-4 p-3", [
      box("h-5 w-10 border-2 p-1"),
      box("h-5 w-10 m-2"),
    ]),
  },
  {
    name: "grid with fixed and fractional tracks",
    category: "grid",
    width: 300,
    root: box("grid grid-cols-[60px_1fr_2fr] gap-2", [
      box("h-5"),
      box("h-5"),
      box("h-5"),
      box("h-8"),
    ]),
  },
  {
    name: "grid col-span-full spans every track",
    category: "grid",
    width: 300,
    root: box("grid grid-cols-3 gap-2", [
      box("h-5 col-span-full"),
      box("h-5"),
      box("h-5 col-span-2"),
    ]),
  },
  {
    name: "grid auto-fill with fixed tracks",
    category: "grid",
    width: 330,
    root: box("grid grid-cols-[repeat(auto-fill,100px)] gap-2", [
      box("h-5"),
      box("h-5"),
      box("h-5"),
      box("h-5"),
    ]),
  },
  {
    name: "grid min-content and max-content tracks",
    category: "grid",
    width: 300,
    root: box("grid grid-cols-[min-content_max-content_1fr]", [
      text("aa bbbb"),
      text("aa bbbb"),
      box("h-5"),
    ]),
  },
  {
    name: "grid placement and alignment",
    category: "grid",
    width: 300,
    root: box("grid h-30 grid-cols-2 grid-rows-2 place-items-center", [
      box("h-5 w-10 col-start-2"),
      box("h-5 w-10 row-start-2 justify-self-start"),
      box("h-5 w-10 self-end"),
    ]),
  },
  {
    name: "grid of auto columns as a table",
    category: "grid",
    width: 300,
    root: box(
      "grid grid-cols-[auto_auto] justify-items-start gap-x-6 gap-y-2",
      [box("h-5 w-16"), box("h-5 w-10"), box("h-6 w-8"), box("h-5 w-24")],
    ),
  },
  {
    name: "grid auto-fill with minmax columns",
    category: "grid",
    width: 300,
    root: box("grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2", [
      box("h-16"),
      box("h-16"),
      box("h-16"),
      box("h-16"),
      box("h-16"),
    ]),
  },
  {
    name: "grid flowing columns into three rows",
    category: "grid",
    width: 300,
    root: box("grid h-60 grid-flow-col grid-rows-3 gap-3", [
      box("size-16"),
      box("size-16"),
      box("size-16"),
      box("size-16"),
    ]),
  },
  {
    name: "grid auto rows and dense flow",
    category: "grid",
    width: 300,
    root: box("grid grid-flow-row-dense auto-rows-[30px] grid-cols-3", [
      box("col-span-2"),
      box("col-span-2"),
      box(""),
    ]),
  },
  {
    name: "baseline alignment",
    category: "baseline",
    width: 300,
    root: box("flex items-baseline gap-2", [
      text("aa", "pt-4"),
      text("bb"),
      text("cc dd", "w-10 pt-2"),
    ]),
  },
  {
    name: "absolute children inside a relative box",
    category: "absolute",
    width: 300,
    root: box("relative h-30 p-2", [
      box("h-5"),
      box("absolute top-2 left-3 h-5 w-10"),
      box("absolute right-0 bottom-0 h-4 w-4"),
      box("absolute inset-x-4 top-10 h-2"),
    ]),
  },
  {
    name: "absolute layer fills the box behind its content",
    category: "absolute",
    width: 300,
    root: box("relative p-4", [
      box("absolute inset-0 -z-10"),
      box("h-10"),
      text(words),
    ]),
  },
  {
    name: "absolute badge on a corner with negative insets",
    category: "absolute",
    width: 300,
    root: box("relative h-12 w-12", [
      box("h-12 w-12"),
      box("absolute -top-1 -right-1 size-3"),
    ]),
  },
  {
    name: "later in-flow sibling after an absolute child",
    category: "absolute",
    width: 300,
    root: box("relative flex flex-col", [
      box("absolute top-0 left-0 z-10 h-10 w-10"),
      box("h-10"),
      box("h-5 w-20"),
    ]),
  },
  {
    name: "absolute child with percentage insets",
    category: "absolute",
    width: 300,
    root: box("relative h-20", [
      box("absolute inset-[10%]"),
      box("absolute top-1/2 right-1/4 bottom-0 left-1/4"),
    ]),
  },
  {
    name: "right-to-left row",
    category: "rtl",
    width: 300,
    isRightToLeft: true,
    root: box("flex gap-2 ps-4", [
      box("h-5 w-10"),
      box("h-5 grow"),
      box("h-5 w-10 me-3"),
    ]),
  },
  {
    name: "right-to-left grid and absolute box",
    category: "rtl",
    width: 300,
    isRightToLeft: true,
    root: box("relative grid grid-cols-3 gap-2", [
      box("h-5 col-span-2"),
      box("h-5"),
      box("absolute start-2 top-8 h-4 w-4"),
    ]),
  },
  {
    name: "nested flex and grid",
    category: "nested",
    width: 300,
    root: box("flex flex-col gap-2 p-2", [
      box("grid grid-cols-2 gap-1", [
        box("h-5"),
        box("flex justify-end", [box("h-5 w-5")]),
      ]),
      box("flex gap-1", [box("flex-1", [text(words)]), box("h-5 w-20")]),
    ]),
  },
  {
    name: "percentages inside content-sized containers",
    category: "sizes",
    width: 300,
    root: box("flex items-start gap-2", [
      box("flex w-fit flex-col", [box("h-5 w-1/2"), box("h-5 w-20")]),
      box("grid w-fit grid-cols-[auto] gap-1", [
        box("h-1/2 w-10"),
        text("abc"),
        box("h-5 w-[150%]"),
      ]),
    ]),
  },
  {
    name: "lowered column stretches its children",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-2 p-3 bg-red-500", [
      box("h-5"),
      box("p-1", [text(words)]),
      box("h-5 w-20"),
    ]),
  },
  {
    name: "lowered column centers sized children",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col items-center gap-3", [
      box("h-5 w-10"),
      box("h-5 w-1/2"),
      box("h-5 w-20"),
    ]),
  },
  {
    name: "lowered column aligns to the end in right-to-left",
    category: "lowered",
    width: 300,
    isRightToLeft: true,
    isLowered: true,
    root: box("flex flex-col items-end gap-1 border-2 px-2", [
      box("h-4 w-10"),
      box("h-4 w-16"),
    ]),
  },
  {
    name: "lowered row of fixed items",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex items-center gap-2 p-2", [
      box("h-5 w-10 shrink-0"),
      box("h-10 w-12 shrink-0"),
      box("h-3 w-8 shrink-0"),
    ]),
  },
  {
    name: "lowered column nested in a column",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-4", [
      box("flex flex-col gap-1 p-2", [box("h-5"), box("h-5 w-10")]),
      box("h-8"),
    ]),
  },
  {
    name: "lowered column keeps its absolute layers",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("relative flex flex-col gap-2 p-3", [
      box("absolute inset-0 -z-10"),
      box("h-5"),
      box("h-5 w-10"),
      box("absolute -top-1 -right-1 size-2"),
    ]),
  },
  {
    name: "sectioning tags lay out as boxes",
    category: "sectioning",
    width: 300,
    root: tagged("main", "p-2", [
      tagged("header", "flex items-center gap-2 p-1", [
        box("h-6 w-6 shrink-0"),
        text(words),
      ]),
      tagged("nav", "flex gap-1", [box("h-4 w-10"), box("h-4 w-12")]),
      tagged("article", "mt-2 border-2 p-2", [
        tagged("section", "grid grid-cols-2 gap-2", [box("h-5"), box("h-8")]),
        tagged("aside", "w-20 p-1", [text("aa bbb")]),
      ]),
      tagged("footer", "mt-1 h-4"),
    ]),
  },
  {
    name: "lowered sectioning column",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: tagged("section", "flex flex-col gap-2 p-3", [
      tagged("header", "h-5"),
      tagged("article", "p-1", [text(words)]),
      tagged("footer", "h-5 w-20"),
    ]),
  },
  {
    name: "lowered column fits wrapping text to the column",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col items-start gap-2 p-3", [
      text(`${words} ${words}`),
      text("aa bbb"),
      box("h-5 w-10"),
    ]),
  },
  {
    name: "lowered columns center and end text in a block",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("p-2", [
      box("flex flex-col items-center gap-1 w-fit", [
        text("aa bbb c"),
        text("dddd"),
      ]),
      box("flex flex-col items-end gap-1 px-2", [text(words), text("ee")]),
      box("flex flex-col items-center gap-1", [text(`${words} ${words}`)]),
    ]),
  },
  {
    name: "lowered column stretches text",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-1 p-2", [
      text(words),
      text("aa"),
      box("h-3 w-1/2"),
    ]),
  },
  {
    name: "lowered columns nest the way a page does",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("p-1", [
      box("flex flex-col items-start gap-3 w-fit p-4", [
        text("aa"),
        box("flex flex-col items-start gap-1 w-fit", [
          text("bbb"),
          text(`${words} cc`),
          box("flex items-center gap-1.5 w-fit", [
            box("h-3 w-3 shrink-0"),
            text("dddd ee"),
          ]),
        ]),
        box("flex flex-col items-start gap-1 w-fit", [
          text("c"),
          text("dd ee"),
        ]),
      ]),
    ]),
  },
  {
    name: "lowered rows shrink one text beside fixed items",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2", [box("h-6 w-6 shrink-0"), text(words)]),
      box("flex items-end gap-2 w-fit", [
        text("aa bbb"),
        box("h-8 w-4 shrink-0"),
      ]),
      box("flex items-start gap-2 w-fit", [
        box("h-4 w-8 shrink-0"),
        text(`${words} ${words}`),
      ]),
    ]),
  },
  {
    name: "lowered row pushes its end with a flex-1 spacer",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-2", [
      box("flex items-center gap-2 p-1", [
        text("aa"),
        box("flex-1"),
        box("h-4 w-4 shrink-0"),
      ]),
      box("flex items-center gap-2 w-full", [
        box("h-4 w-4 shrink-0"),
        text(words),
        box("flex-1"),
      ]),
    ]),
  },
  {
    name: "lowered row centers its items when a parent row stretches it",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex gap-2", [
      box("h-20 w-10 shrink-0"),
      box("flex items-center gap-1", [box("h-4 w-4 shrink-0"), text("aa bbb")]),
      box("flex items-end gap-1", [text("c")]),
    ]),
  },
  {
    name: "lowered columns shrink in a parent row by their longest word",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("flex gap-2", [
      box("flex flex-col items-start gap-1", [text(words), text("aa")]),
      box("flex flex-col gap-1", [text("bbb ccc dd ee")]),
    ]),
  },
  {
    name: "lowered column keeps a word wider than itself",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-center gap-1", [
        text("aaaaaaaaaaaa"),
        text("bb"),
      ]),
      box("flex flex-col items-start gap-1", [text("aaaaaaaaaa b")]),
    ]),
  },
  {
    name: "lowered row lays out right to left",
    category: "lowered",
    width: 300,
    isRightToLeft: true,
    isLowered: true,
    root: box("flex items-center gap-2 px-3", [
      box("h-6 w-4 shrink-0"),
      text("aa bbb"),
    ]),
  },
  {
    name: "lowered row shrinks several texts by their widths",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("flex flex-col gap-2", [
      box("flex items-center gap-2", [
        text(words),
        text("aa bbb c dddd"),
        box("h-4 w-4 shrink-0"),
      ]),
      box("flex items-end gap-2 px-1", [
        text("aa bbb"),
        text(`${words} ${words}`),
        text("c dd"),
      ]),
    ]),
  },
  {
    name: "lowered w-fit rows fit and shrink their texts",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("p-2", [
      box("flex items-start gap-2 w-fit", [
        text(words),
        text(`${words} ${words}`),
      ]),
      box("flex items-center gap-2 w-fit", [text("aa"), text("bbb")]),
      box("flex items-center gap-2 w-fit", [
        text("aa"),
        box("flex-1"),
        box("h-4 w-4 shrink-0"),
      ]),
    ]),
  },
  {
    name: "lowered rows justify their items",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-1", [
      ...["end", "center", "between", "around", "evenly", "stretch"].map(
        (justify) =>
          box(`flex items-center gap-2 justify-${justify}`, [
            box("h-4 w-6 shrink-0"),
            text("aa"),
            box("h-6 w-4"),
          ]),
      ),
      box("flex items-center justify-between", [text("aa")]),
      box("flex items-center justify-around", [text("aa")]),
      box("flex items-center justify-center", [text(`${words} ${words}`)]),
    ]),
  },
  {
    name: "lowered rows grow their items",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex flex-col gap-1", [
      box("flex items-center gap-2", [
        text("aa", "grow"),
        box("h-4 w-10"),
        text("bbb", "flex-1"),
      ]),
      box("flex items-start gap-2", [
        box("h-4 basis-12 grow"),
        box("h-4 w-6 grow-2"),
        text(words, "flex-1"),
      ]),
      box("flex items-center gap-2 w-fit", [text("aa", "flex-1"), text("bbb")]),
    ]),
  },
  {
    name: "lowered rows overflow when nothing shrinks further",
    category: "lowered",
    width: 100,
    isLowered: true,
    root: box("flex flex-col gap-1", [
      box("flex items-center gap-2", [
        box("h-4 w-20 shrink-0"),
        text("aaaa bbbb"),
        text("cc"),
      ]),
      box("flex items-center gap-2 justify-center", [
        box("h-4 w-20 shrink-0"),
        text("aaaa"),
      ]),
    ]),
  },
  {
    name: "lowered rows nest rows and columns",
    category: "lowered",
    width: 250,
    isLowered: true,
    root: box("flex items-start gap-3 border-2 px-2", [
      box("flex flex-col gap-1", [text("aa bbb"), text(words)]),
      box("flex items-center gap-1", [
        box("h-3 w-3 shrink-0"),
        text("cc dddd"),
      ]),
      text("ee", "w-20"),
      text("ff gg", "px-3"),
    ]),
  },
  {
    name: "lowered columns justify inside a row that stretches them",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("flex gap-2", [
      box("h-20 w-10 shrink-0"),
      box("flex flex-col items-center justify-center gap-1", [
        text("aa"),
        text("bbb"),
      ]),
      box("flex flex-col justify-end gap-1", [text("c")]),
    ]),
  },
  {
    name: "native columns fit, center, and end wrapping text",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("p-2", [
      box("flex flex-col items-start gap-2 w-fit p-3", [
        text(`${words} ${words}`),
        text("aa bbb"),
      ]),
      box("flex flex-col items-center gap-1 w-fit", [
        text(`${words} ${words}`),
        text("aa"),
      ]),
      box("flex flex-col items-end gap-1 w-fit px-2", [
        text(words),
        text("c dd"),
      ]),
    ]),
  },
  {
    name: "native columns keep a word wider than themselves",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-center gap-1 w-fit", [
        text("aaaaaaaaaaaa"),
        text("bb"),
      ]),
      box("flex flex-col items-start gap-1 w-fit", [
        text("aaaaaaaaaa b cc"),
        text("dd"),
      ]),
    ]),
  },
  {
    name: "native rows wrap their one text",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("flex flex-col items-start gap-2 w-fit", [
      box("flex items-center gap-2 w-fit", [text(words)]),
      box("flex items-end gap-2 w-fit", [
        box("flex flex-col items-start gap-1 w-fit", [
          text("aa"),
          text(`${words} cc`),
        ]),
      ]),
      box("flex items-start gap-2 w-fit", [text("aaaaaaaaaaaaaaaaaa b")]),
    ]),
  },
  {
    name: "native full rows push their end with a flex-1 spacer",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-full", [text("aa"), box("flex-1")]),
      box("flex items-end gap-3 w-full", [
        text(`${words} ${words}`),
        box("flex-1"),
      ]),
      box("flex items-start gap-2 w-full", [box("flex-1"), text("bbb c")]),
      box("flex items-center gap-1 w-full", [
        text("aaaaaaaaaaaaaaaaaaaaaaa"),
        box("flex-1"),
      ]),
    ]),
  },
  {
    name: "native full rows shrink several texts around a spacer by their widths",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-full", [
        text("aa"),
        box("flex-1"),
        text("bbb"),
      ]),
      box("flex items-start gap-2 w-full", [
        text(words),
        box("flex-1"),
        text("aa bbb c dddd"),
      ]),
      box("flex items-end gap-3 w-full", [
        text("aa bbb"),
        box("flex-1"),
        text(`${words} ${words}`),
        text("c dd"),
      ]),
      box("flex items-center gap-1 w-full", [
        text("aaaaaaaaaaaaaaaaaaaa"),
        box("flex-1"),
        text("bbb cc"),
      ]),
    ]),
  },
  {
    name: "native full rows without a spacer start at the leading edge",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-full", [text("aa")]),
      box("flex items-center gap-2 w-full", [text("aa"), text("bbb")]),
      box("flex items-start gap-2 w-full", [
        text(words),
        text("aa bbb c dddd"),
      ]),
    ]),
  },
  {
    name: "native full rows split their space between equal spacers",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-full", [
        box("flex-1"),
        text("aa"),
        box("flex-1"),
      ]),
      box("flex items-center gap-2 w-full", [
        text("aa"),
        box("flex-1"),
        text("bbb"),
        box("flex-1"),
        text("c"),
      ]),
      box("flex items-center gap-2 w-full", [
        box("grow"),
        text(`${words} ${words}`),
        box("grow"),
      ]),
    ]),
  },
  {
    name: "native full rows lay out right to left",
    category: "lowered",
    width: 200,
    isRightToLeft: true,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-full", [text("aa"), text("bbb")]),
      box("flex items-center gap-2 w-full", [
        text("aa"),
        box("flex-1"),
        text(words),
      ]),
    ]),
  },
  {
    name: "a native full row at the root shrinks two texts around its spacer",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("flex items-center gap-2 w-full", [
      text(words),
      box("flex-1"),
      text("aa bbb c"),
    ]),
  },
  {
    name: "a native full row at the root wraps its text before its spacer",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("flex items-center gap-2 w-full", [text(words), box("flex-1")]),
  },
  {
    name: "a w-fit row at the root clamps to the available width",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("flex items-center gap-3 w-fit p-4", [
      box("h-5 w-10 shrink-0"),
      text(words),
    ]),
  },
  {
    name: "a native w-fit row at the root clamps to the available width",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("flex items-center gap-2 w-fit p-4", [text(words)]),
  },
  {
    name: "w-fit rows in a block box clamp to its width",
    category: "lowered",
    width: 160,
    isLowered: true,
    root: box("p-2", [
      box("flex items-center gap-2 w-fit", [text(words)]),
      box("flex items-center gap-3 w-fit", [
        box("h-5 w-10 shrink-0"),
        text(words),
      ]),
    ]),
  },
  {
    name: "native columns nest the way a page does",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("p-1", [
      box("flex flex-col items-start gap-3 w-fit p-4", [
        text("aa"),
        box("flex flex-col items-start gap-1 w-fit", [
          text("bbb"),
          text(`${words} cc`),
          box("flex items-center gap-1.5 w-fit", [text("dddd ee")]),
        ]),
        box("flex flex-col items-center gap-1 w-fit", [
          text("c"),
          text("dd ee"),
        ]),
      ]),
    ]),
  },
  {
    name: "lowered column nested in a column from a stylesheet",
    category: "lowered",
    width: 300,
    isLowered: true,
    twin: "lowered column nested in a column",
    css: stylesheet(nestedColumns),
    root: nestedColumnsOf((name, children) => box(name, children)),
  },
  {
    name: "lowered column nested in a column from style strings",
    category: "lowered",
    width: 300,
    isLowered: true,
    twin: "lowered column nested in a column",
    root: nestedColumnsOf((name, children) =>
      styled(nestedColumns[name], children),
    ),
  },
  {
    name: "native columns nest the way a page does from a stylesheet",
    category: "lowered",
    width: 300,
    isLowered: true,
    twin: "native columns nest the way a page does",
    css: stylesheet(pageColumns),
    root: pageColumnsOf((name, children) => box(name, children)),
  },
  {
    name: "native columns nest the way a page does from style strings",
    category: "lowered",
    width: 300,
    isLowered: true,
    twin: "native columns nest the way a page does",
    root: pageColumnsOf((name, children) =>
      styled(pageColumns[name], children),
    ),
  },
  {
    name: "native columns shrink in a parent row by their longest word",
    category: "lowered",
    width: 200,
    isLowered: true,
    root: box("flex gap-2", [
      box("flex flex-col items-start gap-1 w-fit", [text(words), text("aa")]),
      box("flex flex-col items-center gap-1 w-fit", [text("bbb ccc dd ee")]),
      box("h-4 w-24 shrink-0"),
    ]),
  },
  {
    name: "native column aligns to the end in right-to-left",
    category: "lowered",
    width: 200,
    isRightToLeft: true,
    isLowered: true,
    root: box("p-2", [
      box("flex flex-col items-end gap-1 w-fit px-2", [
        text(words),
        text("aa"),
      ]),
      box("flex flex-col items-start gap-1 w-fit", [text("bbb c")]),
    ]),
  },
  {
    name: "native columns keep a long word in a strong span",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-start gap-1 w-fit", [
        tagged("p", "", [raw("aa "), inline("strong", "bbbbbbbbbbbb")]),
        text("cc"),
      ]),
    ]),
  },
  {
    name: "lowered columns keep a long word in a strong span",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-start gap-1", [
        tagged("p", "", [raw("aa "), inline("strong", "bbbbbbbbbbbb")]),
        text("cc"),
      ]),
    ]),
  },
  {
    name: "native columns keep a long word in markdown",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-start gap-1 w-fit", [
        { ...text("aa bbbbbbbbbbbb"), isMarkdown: true },
        text("cc"),
      ]),
    ]),
  },
  {
    name: "native columns keep a long tracked word",
    category: "lowered",
    width: 300,
    isLowered: true,
    root: box("w-20", [
      box("flex flex-col items-start gap-1 w-fit", [
        text("aa bbbbbbbbbb", "tracking-[0.25px]"),
        text("cc"),
      ]),
    ]),
  },
  {
    name: "text and inline elements share lines in a block box",
    category: "inline",
    width: 300,
    root: box("p-2", [
      box("w-24", [
        raw("aa "),
        inline("span", "bbb"),
        raw(" c "),
        inline("strong", "dddd"),
        raw(" ee "),
        inline("a", "fff"),
        raw(" gg "),
        inline("span", "hh"),
        raw(" i "),
        inline("strong", "j"),
      ]),
      box("h-5"),
    ]),
  },
  {
    name: "an inline run sits between block children",
    category: "inline",
    width: 300,
    root: box("w-32", [
      box("h-4"),
      raw("aa bbb "),
      inline("span", "cc dddd"),
      raw(" e"),
      box("h-4 w-10"),
      inline("a", "fff gg"),
    ]),
  },
  {
    name: "adjacent text in a flex box is one item",
    category: "inline",
    width: 300,
    root: box("flex gap-2", [
      raw("aa "),
      raw("bb"),
      inline("span", "cc"),
      box("h-4 w-6"),
    ]),
  },
  {
    name: "sibling margins collapse",
    category: "margins",
    width: 200,
    root: box("", [
      box("h-4 mb-4"),
      box("h-4 mt-6"),
      box("h-4 -mt-2"),
      box("mt-3 mb-5"),
      box("h-4 mt-2"),
    ]),
  },
  {
    name: "a child's margins collapse through its parent",
    category: "margins",
    width: 200,
    root: box("", [
      box("h-4"),
      box("mt-4", [box("h-4 mt-6"), box("h-4 mb-8")]),
      box("h-4 mt-2"),
      box("", [box("", [box("h-4 mt-10")])]),
    ]),
  },
  {
    name: "padding, borders, and flex keep a child's margins inside",
    category: "margins",
    width: 200,
    root: box("", [
      box("pt-1", [box("h-4 mt-4")]),
      box("border-b-2", [box("h-4 mb-4")]),
      box("flex flex-col", [box("h-4 mt-3")]),
      box("h-10", [box("h-4 mb-6")]),
      box("h-4 mt-2"),
    ]),
  },
  {
    name: "container below sm keeps a column",
    category: "container",
    width: 300,
    root: box("@container", [
      box("flex flex-col gap-2 @sm:flex-row", [
        box("h-5 w-10"),
        box("h-5 w-16"),
        box("h-5 w-12"),
      ]),
    ]),
  },
  {
    name: "container at sm flips the column into a row",
    category: "container",
    width: 420,
    root: box("@container", [
      box("flex flex-col gap-2 @sm:flex-row", [
        box("h-5 w-10"),
        box("h-5 w-16"),
        box("h-5 w-12"),
      ]),
    ]),
  },
  {
    name: "container padding narrows the queried width",
    category: "container",
    width: 420,
    root: box("@container px-5", [
      box("flex flex-col gap-2 @sm:flex-row", [
        box("h-5 w-10"),
        box("h-5 w-16"),
      ]),
    ]),
  },
  {
    name: "container variants pick grid columns by width",
    category: "container",
    width: 500,
    root: box("@container", [
      box("grid grid-cols-1 gap-2 @sm:grid-cols-2 @md:grid-cols-3", [
        box("h-5"),
        box("h-5"),
        box("h-5"),
        box("h-5"),
      ]),
    ]),
  },
  {
    name: "container variants size direct children",
    category: "container",
    width: 400,
    root: box("@container flex flex-wrap gap-2", [
      box("h-5 w-full @sm:w-40"),
      box("h-5 w-full @sm:w-40 @md:w-20"),
      text("aa bbb", "w-10 @[300px]:w-20 @max-md:h-10"),
    ]),
  },
  {
    name: "container shows the narrow alternative",
    category: "container",
    width: 300,
    root: box("@container", [
      box("hidden gap-2 @sm:flex", [box("h-5 w-20"), box("h-5 w-20")]),
      box("flex flex-col gap-1 @sm:hidden", [box("h-5 w-20"), box("h-5 w-20")]),
    ]),
  },
  {
    name: "container shows the wide alternative",
    category: "container",
    width: 420,
    root: box("@container", [
      box("hidden gap-2 @sm:flex", [box("h-5 w-20"), box("h-5 w-20")]),
      box("flex flex-col gap-1 @sm:hidden", [box("h-5 w-20"), box("h-5 w-20")]),
    ]),
  },
  {
    name: "nested and named containers",
    category: "container",
    width: 500,
    root: box("@container/outer", [
      box("@container w-[300px]", [
        box("flex flex-col @sm:flex-row @md/outer:p-2", [
          box("h-5 w-10"),
          box("h-5 w-10"),
        ]),
      ]),
    ]),
  },
  {
    name: "containers ignore their content when sized by it",
    category: "container",
    width: 300,
    root: box("flex items-start gap-2", [
      box("@container", [box("h-5 w-20")]),
      box("@container grow", [box("h-5 w-10 @[100px]:w-20")]),
      box("h-5 w-10"),
    ]),
  },
  {
    name: "grow and shrink attributes on flex row children",
    category: "attributes",
    width: 200,
    root: box("flex gap-2", [
      native(text("aa bbb c"), { shrink: false }, "shrink-0"),
      native(text("dd"), { grow: true }, "grow"),
      box("h-5 w-10"),
    ]),
  },
  {
    name: "a positive layout priority keeps a row child from shrinking",
    category: "attributes",
    width: 120,
    root: box("flex gap-2", [
      text(words),
      native(text("aa bbb c"), { layoutpriority: 1 }, "shrink-0"),
    ]),
  },
  {
    name: "infinite widths stretch across a column",
    category: "attributes",
    width: 300,
    root: box("flex flex-col items-center gap-2", [
      native(text("aa bbb"), { maxwidth: "infinity" }, "self-stretch"),
      native(box("h-5"), { minwidth: "infinity" }, "self-stretch"),
      native(box("h-5"), { width: "infinity" }, "self-stretch"),
      native(text("cc", "self-end"), { maxwidth: "infinity" }, ""),
    ]),
  },
  {
    name: "infinite widths share the rest of a row",
    category: "attributes",
    width: 300,
    root: box("flex flex-col gap-2", [
      box("flex gap-2", [
        text("aa bbb c dddd"),
        native(text("ee"), { maxwidth: "infinity" }, "flex-1"),
        box("h-5 w-8"),
      ]),
      box("flex", [
        native(text("aa"), { maxwidth: "infinity" }, "flex-1"),
        native(text("bbbbbb"), { width: "infinity" }, "flex-1"),
      ]),
    ]),
  },
  {
    name: "infinite heights follow the parent's axis",
    category: "attributes",
    width: 200,
    root: box("flex flex-col h-40 gap-2", [
      box("flex h-16 items-start gap-2", [
        text("aa"),
        native(text("bb"), { maxheight: "infinity" }, "self-stretch"),
      ]),
      native(text("cc"), { maxheight: "infinity" }, "flex-1"),
      box("h-10", [native(box("h-2"), { maxheight: "infinity" }, "")]),
    ]),
  },
  {
    name: "infinite widths fill block flow",
    category: "attributes",
    width: 200,
    root: box("p-2", [
      native(box("h-5"), { maxwidth: "infinity" }, "w-[stretch]"),
      native(text("aa bbb"), { maxwidth: "infinity" }, "w-[stretch]"),
    ]),
  },
  {
    name: "aspect ratio attribute sizes the open dimension",
    category: "attributes",
    width: 200,
    root: box("flex items-start gap-2", [
      native(box("w-20"), { aspectratio: 2 }, "aspect-[2]"),
      native(box("h-10"), { aspectratio: 0.5 }, "aspect-[0.5]"),
    ]),
  },
  {
    name: "ideal sizes are preferred sizes",
    category: "attributes",
    width: 300,
    root: box("flex flex-col items-start gap-2", [
      native(
        text("aa"),
        {
          minwidth: 80,
          idealwidth: 160,
          maxwidth: 240,
          minheight: 32,
          idealheight: 44,
          maxheight: 60,
        },
        "min-w-20 w-40 max-w-60 min-h-8 h-11 max-h-15",
      ),
      native(text("aa bbb"), { idealwidth: 30 }, "w-[30px]"),
      native(text("aa", "w-12"), { idealwidth: 90 }, ""),
    ]),
  },
  {
    name: "fixed size keeps the max-content size",
    category: "attributes",
    width: 100,
    root: box("flex flex-col gap-2", [
      box("flex gap-2", [
        native(
          text("aa bbb c dddd"),
          { fixedsize: true },
          "w-max h-max shrink-0",
        ),
        text("ee ff gg"),
      ]),
      box("flex flex-col items-stretch", [
        native(text("aa bbb c"), { fixedsize: "horizontal" }, "w-max"),
      ]),
    ]),
  },
  {
    name: "headings take their text style sizes in a flex column",
    category: "typography",
    width: 300,
    root: native(
      box("flex flex-col items-start gap-1", [
        heading("h1", "aa", "text-[28px] font-bold"),
        heading("h2", "aa", "text-[22px] font-bold"),
        heading("h3", "aa", "text-[20px] font-bold"),
        heading("h4", "aa", "text-[17px]"),
        heading("h5", "aa", "text-[15px] font-bold"),
        heading("h6", "aa", "text-[13px] font-bold"),
        text("aa"),
      ]),
      { fontname: "Ahem" },
      "text-[17px]",
    ),
  },
  {
    name: "headings wrap at their text style sizes in a flex row",
    category: "typography",
    width: 150,
    root: native(
      box("flex gap-2", [
        heading("h2", "aa bbb", "text-[22px] font-bold"),
        heading("h4", "aa bbb c", "text-[17px]"),
        text("dd ee"),
      ]),
      { fontname: "Ahem" },
      "text-[17px]",
    ),
  },
  {
    name: "frame alignment places a sized p's text",
    category: "text placement",
    width: 200,
    root: box("flex flex-col items-start gap-2", [
      inked(text("aa", "w-20 h-10")),
      inked(
        native(
          text("aa", "w-20 h-10"),
          { framealignment: "center" },
          "text-center content-center",
        ),
      ),
      inked(
        native(
          text("aa", "w-20 h-10"),
          { framealignment: "bottomTrailing" },
          "text-right content-end",
        ),
      ),
      inked(
        native(
          text("aa bbb", "w-12 h-12"),
          { framealignment: "center" },
          "text-center content-center",
        ),
      ),
    ]),
  },
  {
    name: "align-content places a sized p's text",
    category: "text placement",
    width: 200,
    root: box("flex flex-col items-start gap-2", [
      inked(text("aa", "w-20 h-10 content-center")),
      inked(text("aa", "w-20 h-10 content-end")),
      inked(text("aa bbb", "w-12 h-12 content-center")),
    ]),
  },
  {
    name: "object-fit places an image in its box",
    category: "images",
    width: 300,
    root: box("flex items-start gap-2", [
      inked(image("w-10 h-20 object-contain")),
      inked(image("w-24 h-8 object-contain")),
      inked(image("w-10 h-20 object-cover")),
      inked(image("w-24 h-16 object-cover")),
    ]),
  },
  {
    name: "a covering image stays inside its box",
    category: "images",
    width: 100,
    root: inked(box("p-4", [image("size-10 object-cover")])),
  },
];

export const fixtures: Array<LayoutFixture> = [
  ...authored,
  ...authored
    .filter((fixture) => fixture.isLowered === true && fixture.twin == null)
    .map((fixture) => ({
      ...fixture,
      name: `${fixture.name} on the flexbox engine`,
      isLowered: false,
    })),
];
