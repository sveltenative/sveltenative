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
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    `margin-${side}`,
    `padding-${side}`,
    `border-${side}-width`,
    `border-${side}-style`,
    `border-${side}-color`,
  ]),
];

export type Measured = {
  tag: string;
  rect: [number, number, number, number];
  styles: Record<string, string>;
};

export const TOLERANCE = 1 / 64 + 1e-4;
