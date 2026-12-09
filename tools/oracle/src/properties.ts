export const PROPERTIES = [
  "display",
  "position",
  "box-sizing",
  "visibility",
  "opacity",
  "color",
  "background-color",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "flex-grow",
  "flex-shrink",
  "text-decoration-line",
  "text-decoration-style",
  "text-decoration-color",
  "color-scheme",
  "accent-color",
  "caret-color",
  "direction",
  "unicode-bidi",
  "vertical-align",
  "text-indent",
  "word-spacing",
  "text-overflow",
  "container-type",
  "container-name",
  "grid-template-columns",
  "grid-template-rows",
  "grid-template-areas",
  "grid-auto-flow",
  "grid-auto-columns",
  "grid-auto-rows",
  "grid-row-start",
  "grid-row-end",
  "grid-column-start",
  "grid-column-end",
  "box-shadow",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
  "background-clip",
  "background-origin",
  "transform",
  "translate",
  "scale",
  "rotate",
  "transform-origin",
  "outline-width",
  "outline-style",
  "outline-color",
  "outline-offset",
  "filter",
  "pointer-events",
  "z-index",
  "will-change",
  "overscroll-behavior-x",
  "overscroll-behavior-y",
  "isolation",
  "transition-property",
  "transition-duration",
  "transition-timing-function",
  "transition-delay",
  "transition-behavior",
  "animation-name",
  "animation-duration",
  "animation-timing-function",
  "animation-delay",
  "animation-iteration-count",
  "animation-direction",
  "animation-fill-mode",
  "animation-play-state",
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "vector-effect",
  "stop-color",
  "stop-opacity",
  "content",
  "quotes",
  "counter-reset",
  "counter-increment",
  "counter-set",
  "list-style-type",
  "list-style-position",
  "list-style-image",
  "border-collapse",
  "border-spacing",
  "table-layout",
  "caption-side",
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    `margin-${side}`,
    `padding-${side}`,
    `border-${side}-width`,
    `border-${side}-style`,
    `border-${side}-color`,
  ]),
];

export const SHAPES = [
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
];

export type Geometry = {
  bbox: [number, number, number, number];
  ctm: [number, number, number, number, number, number];
};

export type Measured = {
  tag: string;
  rect: [number, number, number, number];
  rects: Array<[number, number, number, number]>;
  text: Array<[number, number, number, number]>;
  styles: Record<string, string>;
  hit: number;
  inSvg: boolean;
  geometry: Geometry | null;
};

export const PSEUDOS = ["marker", "before", "after"] as const;

export const PSEUDO_PROPERTIES = [
  "display",
  "content",
  "color",
  "background-color",
  "font-size",
  "font-weight",
  "line-height",
  "margin-left",
  "margin-right",
  "unicode-bidi",
];

export const TOLERANCE = 1 / 64 + 1e-4;
export const GEOMETRY_TOLERANCE = 1e-3;

export const SEEK_FIXTURES = ["Seek"];
export const SEEK_TIMES = [0, 150, 400, 650, 990];
export const SEEK_PROPERTIES = [
  "transform",
  "translate",
  "scale",
  "rotate",
  "opacity",
  "color",
  "background-color",
  "width",
  "box-shadow",
  "filter",
];
