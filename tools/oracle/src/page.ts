import { mount } from "svelte";
import type { Measured } from "./properties.ts";
import { fixtures } from "./fixtures.ts";

type Box = [number, number, number, number];

function textRects(element: Element): Array<Box> {
  const out: Array<Box> = [];
  for (const child of element.childNodes) {
    if (child.nodeType !== Node.TEXT_NODE) continue;
    const range = document.createRange();
    range.selectNodeContents(child);
    for (const rect of range.getClientRects()) {
      if (rect.width > 0) out.push([rect.x, rect.y, rect.width, rect.height]);
    }
  }
  return out;
}

function clientRects(element: Element, isInline: boolean): Array<Box> {
  const out: Array<Box> = [];
  for (const rect of element.getClientRects()) {
    const previous = out.at(-1);
    const isCulledPiece =
      isInline &&
      previous?.[1] === rect.y &&
      previous[3] === rect.height &&
      Math.abs(previous[0] + previous[2] - rect.x) < 1e-3;
    if (previous != null && isCulledPiece) previous[2] += rect.width;
    else out.push([rect.x, rect.y, rect.width, rect.height]);
  }
  return out;
}

function measure(properties: ReadonlyArray<string>): Array<Measured> {
  const out: Array<Measured> = [];
  for (const element of document.body.querySelectorAll("*")) {
    const { x, y, width, height } = element.getBoundingClientRect();
    const computed = getComputedStyle(element);
    const styles: Record<string, string> = {};
    for (const property of properties)
      styles[property] = computed.getPropertyValue(property);
    out.push({
      tag: element.localName,
      rect: [x, y, width, height],
      rects: clientRects(element, computed.display === "inline"),
      text: textRects(element),
      styles,
    });
  }
  return out;
}

Object.assign(globalThis, { measure });

const name = new URLSearchParams(location.search).get("fixture") ?? "";
const component = fixtures.get(name);
if (component == null) throw new Error(`unknown fixture ${name}`);
await document.fonts.load("16px Ahem");
mount(component, { target: document.body });
await Promise.allSettled(
  [...document.images].map(async (image) => image.decode()),
);
document.body.dataset.ready = "";
