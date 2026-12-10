export type ResizerCase = {
  name: string;
  style: string;
  dir?: "rtl";
  from: [x: number, y: number];
  by: [dx: number, dy: number];
};

const WIDE = "left: 10px; width: 164px; height: 30px;";
const NARROW = "left: 270px; width: 100px; height: 30px;";
const BORDER_BOX =
  "left: 10px; box-sizing: border-box; width: 170px; height: 36px;";

export const RESIZER_CASES: Array<ResizerCase> = [
  {
    name: "content-box",
    style: `top: 10px; ${WIDE}`,
    from: [176, 42],
    by: [50, 50],
  },
  {
    name: "border-box",
    style: `top: 110px; ${BORDER_BOX}`,
    from: [176, 142],
    by: [43, 31],
  },
  {
    name: "minimum",
    style: `top: 210px; ${WIDE}`,
    from: [176, 242],
    by: [-170, -80],
  },
  {
    name: "border-box minimum",
    style: `top: 310px; ${BORDER_BOX}`,
    from: [176, 342],
    by: [-170, -80],
  },
  {
    name: "horizontal",
    style: `top: 410px; ${WIDE} resize: horizontal;`,
    from: [176, 442],
    by: [50, 50],
  },
  {
    name: "vertical",
    style: `top: 510px; ${WIDE} resize: vertical;`,
    from: [176, 542],
    by: [50, 50],
  },
  {
    name: "limits",
    style: `top: 610px; ${WIDE} max-width: 200px; min-height: 40px;`,
    from: [176, 652],
    by: [100, -20],
  },
  {
    name: "touch area",
    style: `top: 710px; ${WIDE} padding: 10px; border-width: 4px;`,
    from: [177, 737],
    by: [30, 20],
  },
  {
    name: "right to left",
    style: "top: 10px; left: 200px; width: 100px; height: 30px;",
    dir: "rtl",
    from: [204, 42],
    by: [-40, 30],
  },
  {
    name: "none",
    style: `top: 110px; ${NARROW} resize: none;`,
    from: [372, 142],
    by: [10, 10],
  },
  { name: "tap", style: `top: 210px; ${NARROW}`, from: [372, 242], by: [0, 0] },
];
