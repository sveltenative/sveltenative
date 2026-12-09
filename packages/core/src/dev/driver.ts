import { flushSync } from "svelte";
import type { HostEnv } from "#host";
import type { Flushed, SNParent } from "#renderer";
import { host } from "#host";
import { body, flush, html, onFlush, SNElement } from "#renderer";
import type { Op } from "./protocol.ts";
import { devState } from "./state.ts";

type Rect = { x: number; y: number; width: number; height: number };
type TreeNode = {
  tag: string;
  id?: string;
  class?: string;
  label?: string;
  text?: string;
  rect?: Rect;
  children?: Array<TreeNode>;
};
type Compound = {
  tag?: string;
  id?: string;
  classes: Array<string>;
  attributes: Array<[string, string | null]>;
};

const STYLES = [
  "display",
  "position",
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "opacity",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
];

const flushes: Array<Flushed> = [];
onFlush((flushed) => {
  flushes.push(flushed);
  if (flushes.length > 200) flushes.shift();
});

function settle(): void {
  flushSync();
  flush();
}

function rects(): Map<number, Rect> {
  const flat = host().layout?.() ?? [];
  const out = new Map<number, Rect>();
  for (let index = 0; index + 4 < flat.length; index += 5) {
    out.set(flat[index] ?? -1, {
      x: flat[index + 1] ?? 0,
      y: flat[index + 2] ?? 0,
      width: flat[index + 3] ?? 0,
      height: flat[index + 4] ?? 0,
    });
  }
  return out;
}

function* elements(root: SNParent): Generator<SNElement> {
  for (const child of root.children()) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* elements(child);
  }
}

function textOf(element: SNElement): string {
  let out = "";
  for (const child of element.children()) {
    if (child instanceof SNElement) out += textOf(child);
    else if (child.kind === "text") out += child.data;
  }
  return out.replaceAll(/\s+/g, " ").trim();
}

function ownText(element: SNElement): string {
  let out = "";
  for (const child of element.children()) {
    if (child.kind === "text") out += child.data;
  }
  return out.replaceAll(/\s+/g, " ").trim();
}

function parseCompound(source: string): Compound {
  const compound: Compound = { classes: [], attributes: [] };
  const tag = /^[a-z][\w-]*/i.exec(source);
  if (tag != null) compound.tag = tag[0].toLowerCase();
  const parts = source
    .slice(tag?.[0].length ?? 0)
    .matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g);
  for (const part of parts) {
    const [, id, className, attribute, value] = part;
    if (id != null) compound.id = id;
    else if (className != null) compound.classes.push(className);
    else if (attribute != null)
      compound.attributes.push([attribute, value ?? null]);
  }
  return compound;
}

function isCompoundMatch(element: SNElement, compound: Compound): boolean {
  if (compound.tag != null && element.tag !== compound.tag) return false;
  if (compound.id != null && element.attributes.get("id") !== compound.id)
    return false;
  const classes = new Set((element.attributes.get("class") ?? "").split(/\s+/));
  for (const className of compound.classes) {
    if (!classes.has(className)) return false;
  }
  for (const [name, value] of compound.attributes) {
    const actual = element.attributes.get(name);
    if (actual == null || (value != null && actual !== value)) return false;
  }
  return true;
}

function isMatch(element: SNElement, compounds: Array<Compound>): boolean {
  const last = compounds.at(-1);
  if (last == null || !isCompoundMatch(element, last)) return false;
  let index = compounds.length - 2;
  let current = element.parent;
  while (index >= 0 && current instanceof SNElement) {
    const compound = compounds[index];
    if (compound != null && isCompoundMatch(current, compound)) index--;
    current = current.parent;
  }
  return index < 0;
}

function find(selector: string): SNElement {
  if (selector.startsWith("text=")) {
    const text = selector.slice("text=".length);
    let found: SNElement | null = null;
    for (const element of elements(body)) {
      if (textOf(element) === text) found = element;
    }
    if (found != null) return found;
  } else {
    const compounds = selector
      .trim()
      .split(/\s+/)
      .map((part) => parseCompound(part));
    for (const element of elements(body)) {
      if (isMatch(element, compounds)) return element;
    }
  }
  throw new Error(`no element matches ${selector}`);
}

function rectOf(element: SNElement): Rect {
  const rect = rects().get(element.id);
  if (rect == null) throw new Error(`<${element.tag}> is not rendered`);
  return rect;
}

function tree(element: SNElement, layout: Map<number, Rect>): TreeNode {
  const node: TreeNode = { tag: element.tag };
  const id = element.attributes.get("id");
  const className = element.attributes.get("class");
  const label = element.attributes.get("aria-label");
  const text = ownText(element);
  const rect = layout.get(element.id);
  if (id != null) node.id = id;
  if (className != null) node.class = className;
  if (label != null) node.label = label;
  if (text !== "") node.text = text;
  if (rect != null) node.rect = rect;
  const children = [...element.children()]
    .filter((child) => child instanceof SNElement)
    .map((child) => tree(child, layout));
  if (children.length > 0) node.children = children;
  return node;
}

function point(args: Array<string>): { x: number; y: number } {
  const target = args.join(" ");
  const coordinates = /^(-?[\d.]+)\s*,\s*(-?[\d.]+)$/.exec(target);
  if (coordinates != null)
    return { x: Number(coordinates[1]), y: Number(coordinates[2]) };
  const rect = rectOf(find(target));
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function serializable(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    const text = JSON.stringify(value);
    return JSON.parse(text) as unknown;
  } catch {
    return String(value);
  }
}

function env(args: Array<string>): HostEnv {
  const out: HostEnv = {};
  for (const arg of args) {
    const [key, value = ""] = arg.split("=", 2);
    switch (key) {
      case "dark": {
        out.dark = value !== "false" && value !== "0";
        break;
      }
      case "fontScale":
      case "width":
      case "height": {
        out[key] = Number(value);
        break;
      }
      default: {
        throw new Error(`unknown preference ${arg}`);
      }
    }
  }
  return out;
}

function clock(args: Array<string>): unknown {
  const state = devState().clock;
  const [action, amount] = args;
  switch (action) {
    case "pause": {
      state.pause();
      break;
    }
    case "resume": {
      state.resume();
      break;
    }
    case "advance": {
      state.advance(Number(amount ?? 0));
      break;
    }
    case "now":
    case undefined: {
      break;
    }
    default: {
      throw new Error(`unknown clock action ${action}`);
    }
  }
  settle();
  return { now: state.now(), isPaused: state.isPaused };
}

function perf(): unknown {
  let total = 0;
  let longest = 0;
  let words = 0;
  for (const flushed of flushes) {
    total += flushed.milliseconds;
    longest = Math.max(longest, flushed.milliseconds);
    words += flushed.words;
  }
  return {
    flushes: flushes.length,
    totalMilliseconds: total,
    longestMilliseconds: longest,
    words,
    recent: flushes.slice(-10),
  };
}

export async function drive(op: Op, args: Array<string>): Promise<unknown> {
  const native = host();
  switch (op) {
    case "tree": {
      const root = args.length > 0 ? find(args.join(" ")) : html;
      return tree(root, rects());
    }
    case "layout": {
      return rectOf(find(args.join(" ")));
    }
    case "styles": {
      const [selector = "body", ...properties] = args;
      const element = find(selector);
      const computed = native.computed;
      if (computed == null) throw new Error("this host has no computed styles");
      return Object.fromEntries(
        (properties.length > 0 ? properties : STYLES).map((property) => [
          property,
          computed(element.id, property),
        ]),
      );
    }
    case "screenshot": {
      if (native.screenshot == null)
        throw new Error("this host cannot take screenshots");
      return { png: native.screenshot() };
    }
    case "tap": {
      if (native.tap == null) throw new Error("this host cannot tap");
      const { x, y } = point(args);
      native.tap(x, y);
      settle();
      return { x, y };
    }
    case "type": {
      throw new Error("type lands with text inputs");
    }
    case "scroll": {
      throw new Error("scroll lands with scroll views");
    }
    case "eval": {
      return serializable(
        await Promise.resolve(globalThis.eval(args.join(" "))),
      );
    }
    case "logs": {
      return devState().logs.slice(-Number(args[0] ?? 50));
    }
    case "clock": {
      return clock(args);
    }
    case "perf": {
      return perf();
    }
    case "prefer": {
      if (native.setEnv == null)
        throw new Error("this host cannot change preferences");
      native.setEnv(env(args));
      settle();
      return env(args);
    }
  }
}

devState().drive = drive;
