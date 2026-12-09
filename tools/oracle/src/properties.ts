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
