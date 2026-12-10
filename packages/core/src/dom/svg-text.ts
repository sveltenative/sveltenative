import type { SNElement } from "#renderer";
import { interfaces, textQuery } from "#renderer";
import { DOMException } from "#web/events";
import { DOMPoint, DOMRect } from "#web/geometry";

type Char = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const EPSILON = 1e-3;

function charsOf(element: SNElement): Array<Char | null> {
  return (
    textQuery<Array<Char | null>>({ op: "svgChars", node: element.nodeId }) ??
    []
  );
}

function apply(char: Char, u: number, v: number): [number, number] {
  const [a, b, c, d, e, f] = char;
  return [a * u + c * v + e, b * u + d * v + f];
}

function advanceOf(char: Char | null): number {
  if (char == null) return 0;
  const [x0, y0] = apply(char, char[6], 0);
  const [x1, y1] = apply(char, char[7], 0);
  return Math.hypot(x1 - x0, y1 - y0);
}

function required(method: string, count: number, present: number): void {
  if (present >= count) return;
  throw new TypeError(
    `Failed to execute '${method}' on 'SVGTextContentElement': ${count} argument${count === 1 ? "" : "s"} required, but only ${present} present.`,
  );
}

function charAt(
  element: SNElement,
  method: string,
  args: Array<unknown>,
): Char | null {
  required(method, 1, args.length);
  const index = Number(args[0]) >>> 0;
  const chars = charsOf(element);
  if (index >= chars.length)
    throw new DOMException(
      `Failed to execute '${method}' on 'SVGTextContentElement': The charnum provided (${index}) is greater than ${index === chars.length ? "or equal to " : ""}the maximum bound (${chars.length}).`,
      "IndexSizeError",
    );
  return chars[index] ?? null;
}

function method(
  run: (this: SNElement, ...args: Array<unknown>) => unknown,
): PropertyDescriptor {
  return { configurable: true, writable: true, value: run };
}

function position(edge: 6 | 7, name: string): PropertyDescriptor {
  return method(function (this: SNElement, ...args) {
    const char = charAt(this, name, args);
    if (char == null) return new DOMPoint(0, 0);
    const [x, y] = apply(char, char[edge], 0);
    return new DOMPoint(x, y);
  });
}

export function installSvgText(): void {
  interfaces.define({
    getNumberOfChars: method(function (this: SNElement) {
      return charsOf(this).length;
    }),
    getComputedTextLength: method(function (this: SNElement) {
      let total = 0;
      for (const char of charsOf(this)) total += advanceOf(char);
      return total;
    }),
    getSubStringLength: method(function (this: SNElement, ...args) {
      required("getSubStringLength", 2, args.length);
      const start = Number(args[0]) >>> 0;
      const count = Number(args[1]) >>> 0;
      const chars = charsOf(this);
      if (start >= chars.length)
        throw new DOMException(
          `Failed to execute 'getSubStringLength' on 'SVGTextContentElement': The charnum provided (${start}) is greater than ${start === chars.length ? "or equal to " : ""}the maximum bound (${chars.length}).`,
          "IndexSizeError",
        );
      const range = chars.slice(start, start + count);
      let total = 0;
      for (const char of range) total += advanceOf(char);
      return total;
    }),
    getStartPositionOfChar: position(6, "getStartPositionOfChar"),
    getEndPositionOfChar: position(7, "getEndPositionOfChar"),
    getExtentOfChar: method(function (this: SNElement, ...args) {
      const char = charAt(this, "getExtentOfChar", args);
      if (char == null) return new DOMRect(0, 0, 0, 0);
      const xs: Array<number> = [];
      const ys: Array<number> = [];
      for (const u of [char[6], char[7]])
        for (const v of [char[8], char[9]]) {
          const [x, y] = apply(char, u, v);
          xs.push(x);
          ys.push(y);
        }
      const left = Math.min(...xs);
      const top = Math.min(...ys);
      return new DOMRect(
        left,
        top,
        Math.max(...xs) - left,
        Math.max(...ys) - top,
      );
    }),
    getRotationOfChar: method(function (this: SNElement, ...args) {
      return charAt(this, "getRotationOfChar", args)?.[10] ?? 0;
    }),
    getCharNumAtPosition: method(function (this: SNElement, ...args) {
      const point = (args[0] ?? {}) as { x?: unknown; y?: unknown };
      const x = Number(point.x ?? 0);
      const y = Number(point.y ?? 0);
      for (const [index, char] of charsOf(this).entries()) {
        if (char == null) continue;
        const [a, b, c, d, e, f, u0, u1, v0, v1] = char;
        const det = a * d - b * c;
        if (det === 0) continue;
        const u = (d * (x - e) - c * (y - f)) / det;
        const v = (a * (y - f) - b * (x - e)) / det;
        if (
          u >= u0 - EPSILON &&
          u <= u1 + EPSILON &&
          v >= v0 - EPSILON &&
          v <= v1 + EPSILON
        )
          return u >= u1 - EPSILON ? index + 1 : index;
      }
      return -1;
    }),
  });
}
