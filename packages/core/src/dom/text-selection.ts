import type { HostDetail } from "#web/channel";
import {
  caretPoint,
  computedOf,
  document,
  flush,
  highlightColor,
  highlightRects,
  letterPoint,
  nativeHost,
  onLayout,
  selection,
  SNElement,
  SNText,
  suppressClick,
  textHooks,
  wordBounds,
} from "#renderer";
import { callHost, onHostEvent } from "#web/channel";
import { Event, MouseEvent } from "#web/events";
import type { TreeNode } from "./selection.ts";
import { clipboardHtml, clipboardText } from "./clipboard-html.ts";
import { Range, selectionHooks } from "./selection.ts";

type Point = [TreeNode, number];
type Handle = "start" | "end";

const MENUS: Record<string, Array<string>> = {
  ios: ["copy", "lookUp", "translate", "share"],
  android: ["copy", "share", "selectAll"],
};

const state: {
  isActive: boolean;
  isMenuShown: boolean;
  isApplying: boolean;
  isQueued: boolean;
  drag: { handle: Handle; dy: number } | null;
  shown: string;
} = {
  isActive: false,
  isMenuShown: false,
  isApplying: false,
  isQueued: false,
  drag: null,
  shown: "null",
};

export class DataTransfer {
  private readonly items = new Map<string, string>();

  get types(): Array<string> {
    return [...this.items.keys()];
  }

  getData(format: string): string {
    return this.items.get(format.toLowerCase()) ?? "";
  }

  setData(format: string, data: string): void {
    this.items.set(format.toLowerCase(), data);
  }

  clearData(format?: string): void {
    if (format == null) this.items.clear();
    else this.items.delete(format.toLowerCase());
  }
}

export class ClipboardEvent extends Event {
  readonly clipboardData: DataTransfer | null;

  constructor(
    type: string,
    init: EventInit & { clipboardData?: DataTransfer | null } = {},
  ) {
    super(type, init);
    this.clipboardData = init.clipboardData ?? null;
  }
}

function asTree(node: object): TreeNode {
  return node as TreeNode;
}

function elementOf(node: TreeNode): SNElement | null {
  const value: unknown = node;
  if (value instanceof SNElement) return value;
  const parent: unknown = node.parentNode;
  return parent instanceof SNElement ? parent : null;
}

function userSelect(element: SNElement | null): string {
  return element == null ? "none" : computedOf(element, "user-select");
}

function isControl(element: SNElement | null): boolean {
  for (let current = element; current != null; current = current.parentElement)
    if (current.isTextControl || current.tag === "select") return true;
  return false;
}

function wholeOf(element: SNElement | null): SNElement | null {
  let found: SNElement | null = null;
  for (let current = element; current != null; current = current.parentElement)
    if (computedOf(current, "user-select") === "all") found = current;
  return found;
}

function* textsIn(node: SNElement): Generator<SNText> {
  for (const child of node.nodes()) {
    if (child instanceof SNText) yield child;
    else if (child instanceof SNElement) yield* textsIn(child);
  }
}

function contentsRange(element: SNElement): Range {
  const range = new Range();
  const texts = [...textsIn(element)];
  const first = texts[0];
  const last = texts.at(-1);
  if (first == null || last == null) range.selectNodeContents(asTree(element));
  else {
    range.setStart(asTree(first), 0);
    range.setEnd(asTree(last), last.data.length);
  }
  return range;
}

function isBlock(element: SNElement): boolean {
  const display = computedOf(element, "display");
  return !display.startsWith("inline") && display !== "contents";
}

function blockOf(node: SNText): SNElement | null {
  for (
    let current = node.parentElement;
    current != null;
    current = current.parentElement
  )
    if (isBlock(current)) return current;
  return null;
}

function collectRun(
  element: SNElement,
  pieces: Array<[SNText | null, string]>,
): void {
  for (const child of element.nodes()) {
    if (child instanceof SNText) {
      const isSkipped = userSelect(child.parentElement) === "none";
      pieces.push(isSkipped ? [null, "\n"] : [child, child.data]);
    } else if (child instanceof SNElement) {
      if (isBlock(child) || child.tag === "br") pieces.push([null, "\n"]);
      else collectRun(child, pieces);
    }
  }
}

function locate(
  pieces: Array<[SNText | null, string]>,
  starts: Array<number>,
  position: number,
  isEnd: boolean,
): Point | null {
  for (const [index, [piece, data]] of pieces.entries()) {
    const from = starts[index] ?? 0;
    const isInside = isEnd
      ? position > from && position <= from + data.length
      : position >= from && position < from + data.length;
    if (piece != null && isInside) return [asTree(piece), position - from];
  }
  return null;
}

function wordAround(node: SNText, offset: number): Range | null {
  const block = blockOf(node);
  if (block == null) return null;
  const pieces: Array<[SNText | null, string]> = [];
  collectRun(block, pieces);
  const starts: Array<number> = [];
  let text = "";
  let at = -1;
  for (const [piece, data] of pieces) {
    starts.push(text.length);
    if (piece === node) at = text.length + offset;
    text += data;
  }
  if (at < 0) return null;
  const bounds = wordBounds(text);
  for (let index = 0; index + 1 < bounds.length; index += 2) {
    const start = bounds[index] ?? 0;
    const end = bounds[index + 1] ?? 0;
    if (at < start || at >= end) continue;
    const first = locate(pieces, starts, start, false);
    const last = locate(pieces, starts, end, true);
    if (first == null || last == null) return null;
    const range = new Range();
    range.setStart(first[0], first[1]);
    range.setEnd(last[0], last[1]);
    return range;
  }
  return null;
}

function canSelect(node: TreeNode): boolean {
  const target = elementOf(node);
  if (target == null) return false;
  return target.dispatchEvent(
    new Event("selectstart", { bubbles: true, cancelable: true }),
  );
}

function apply(range: Range | null, isActive: boolean): void {
  state.isApplying = true;
  if (range == null) selection.removeAllRanges();
  else {
    selection.removeAllRanges();
    selection.addRange(range);
  }
  state.isApplying = false;
  state.isActive = isActive;
  state.isMenuShown = isActive;
  render();
}

function didSelectAt(x: number, y: number, hit: SNElement): boolean {
  const whole = wholeOf(hit);
  if (whole != null) {
    if (canSelect(asTree(whole))) apply(contentsRange(whole), true);
    return true;
  }
  const caret = caretPoint(x, y);
  if (caret == null || userSelect(elementOf(caret[0])) === "none") return false;
  if (!canSelect(caret[0])) return true;
  const value: unknown = caret[0];
  const word =
    letterPoint(x, y) == null || !(value instanceof SNText)
      ? null
      : wordAround(value, caret[1]);
  if (word != null) {
    apply(word, true);
    return true;
  }
  const range = new Range();
  range.setStart(caret[0], caret[1]);
  apply(range, false);
  return true;
}

function didLongPress(x: number, y: number): boolean {
  flush();
  const hit = document.elementFromPoint(x, y);
  if (hit == null || isControl(hit)) return false;
  const isHandled = didSelectAt(x, y, hit);
  if (isHandled) suppressClick();
  hit.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 2,
    }),
  );
  return isHandled;
}

function tapText(x: number, y: number): void {
  const hit = document.elementFromPoint(x, y);
  state.isActive = false;
  state.isMenuShown = false;
  if (hit == null || isControl(hit)) {
    render();
    return;
  }
  const whole = wholeOf(hit);
  if (whole != null) {
    if (canSelect(asTree(whole))) apply(contentsRange(whole), false);
    return;
  }
  const caret = caretPoint(x, y);
  if (caret == null || userSelect(elementOf(caret[0])) === "none") {
    render();
    return;
  }
  if (!canSelect(caret[0])) return;
  const range = new Range();
  range.setStart(caret[0], caret[1]);
  apply(range, false);
}

function current(): Range | null {
  if (selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const owner = elementOf(range.startContainer);
  if (owner?.isTextControl === true || range.collapsed) return null;
  return range;
}

function highlightParts(
  range: Range,
): Array<{ part: Array<number>; color: string | null }> {
  const root = elementOf(range.commonAncestorContainer);
  if (root == null) return [];
  const parts: Array<{ part: Array<number>; color: string | null }> = [];
  for (const text of textsIn(root)) {
    const parent = text.parentElement;
    if (
      parent == null ||
      !range.intersectsNode(asTree(text)) ||
      userSelect(parent) === "none"
    )
      continue;
    const start = Object.is(range.startContainer, text) ? range.startOffset : 0;
    const end = Object.is(range.endContainer, text)
      ? range.endOffset
      : text.data.length;
    if (end > start)
      parts.push({
        part: [text.nodeId, start, end],
        color: highlightColor(parent),
      });
  }
  return parts;
}

function platformMenu(): Array<string> {
  return MENUS[nativeHost()?.platform ?? "android"] ?? MENUS.android ?? [];
}

function snapshot(): string {
  const range = current();
  if (range == null) return "null";
  const parts = highlightParts(range);
  const boxes = highlightRects(parts.map(({ part }) => part));
  const rects: Array<[number, number, number, number, string | null]> = [];
  for (const [index, values] of boxes.entries())
    for (let at = 0; at + 3 < values.length; at += 4) {
      const width = values[at + 2] ?? 0;
      if (width > 0)
        rects.push([
          values[at] ?? 0,
          values[at + 1] ?? 0,
          width,
          values[at + 3] ?? 0,
          parts[index]?.color ?? null,
        ]);
    }
  if (rects.length === 0) return "null";
  const first = rects[0];
  const last = rects.at(-1);
  const isShown = state.isActive;
  return JSON.stringify({
    rects,
    handles:
      isShown && first !== undefined && last !== undefined
        ? [
            [first[0], first[1], first[3]],
            [last[0] + last[2], last[1], last[3]],
          ]
        : null,
    menu:
      isShown && state.isMenuShown && state.drag == null
        ? platformMenu()
        : null,
    text: isShown ? selection.toString() : "",
  });
}

function render(): void {
  state.isQueued = false;
  const next = snapshot();
  if (next === state.shown) return;
  state.shown = next;
  callHost(
    "text.selection",
    0,
    next === "null" ? {} : (JSON.parse(next) as HostDetail),
  );
}

export function flushTextSelection(): void {
  if (state.isQueued) render();
}

function queueRender(): void {
  if (state.isQueued) return;
  state.isQueued = true;
  queueMicrotask(render);
}

function caretRect(point: Point): [number, number] | null {
  const range = new Range();
  range.setStart(point[0], point[1]);
  const rect = range.getClientRects()[0];
  return rect == null ? null : [rect.top, rect.height];
}

function dragHandle(detail: HostDetail): void {
  const range = current();
  if (range == null) return;
  const handle: Handle = detail.handle === "start" ? "start" : "end";
  const x = Number(detail.x);
  const y = Number(detail.y);
  if (detail.phase === "begin") {
    const moving: Point =
      handle === "start"
        ? [range.startContainer, range.startOffset]
        : [range.endContainer, range.endOffset];
    const rect = caretRect(moving);
    state.drag = { handle, dy: rect == null ? 0 : y - (rect[0] + rect[1] / 2) };
    render();
    return;
  }
  const drag = state.drag;
  if (drag == null) return;
  moveHandle(range, drag, x, y);
  if (detail.phase !== "end") return;
  state.drag = null;
  state.isMenuShown = true;
  render();
}

function moveHandle(
  range: Range,
  drag: { handle: Handle; dy: number },
  x: number,
  y: number,
): void {
  const point = caretPoint(x, y - drag.dy);
  if (point == null || userSelect(elementOf(point[0])) === "none") return;
  const fixed: Point =
    drag.handle === "start"
      ? [range.endContainer, range.endOffset]
      : [range.startContainer, range.startOffset];
  const next = new Range();
  next.setStart(fixed[0], fixed[1]);
  if (next.comparePoint(point[0], point[1]) < 0) {
    next.setStart(point[0], point[1]);
    next.setEnd(fixed[0], fixed[1]);
    drag.handle = "start";
  } else {
    next.setEnd(point[0], point[1]);
    drag.handle = "end";
  }
  if (next.collapsed) return;
  apply(next, true);
}

function didCopy(): boolean {
  const range = current();
  if (range == null) return false;
  const target = elementOf(range.startContainer);
  const data = new DataTransfer();
  const event = new ClipboardEvent("copy", {
    bubbles: true,
    cancelable: true,
    composed: true,
    clipboardData: data,
  });
  target?.dispatchEvent(event);
  const text = event.defaultPrevented
    ? data.getData("text/plain")
    : clipboardText(range);
  const html = event.defaultPrevented
    ? data.getData("text/html")
    : clipboardHtml(range);
  if (text !== "" || html !== "")
    callHost("clipboard.write", 0, { text, html });
  return true;
}

function selectAllText(isActive: boolean): void {
  const range = new Range();
  range.selectNodeContents(asTree(document.body));
  apply(range, isActive);
}

function act(action: unknown): void {
  if (action === "copy") {
    didCopy();
    if (nativeHost()?.platform === "ios") {
      state.isMenuShown = false;
      render();
    } else apply(null, false);
  } else if (action === "selectAll") selectAllText(true);
}

export function installTextSelection(): void {
  selectionHooks.changed = () => {
    if (!state.isApplying) {
      state.isActive = false;
      state.isMenuShown = false;
    }
    queueRender();
  };
  textHooks.tap = tapText;
  textHooks.command = (command) => {
    if (command === "copy") return didCopy();
    if (command !== "selectall") return false;
    selectAllText(false);
    return true;
  };
  onLayout(queueRender);
  onHostEvent("text.press", (_id, detail) => ({
    handled: didLongPress(Number(detail.x), Number(detail.y)),
  }));
  onHostEvent("text.handle", (_id, detail) => {
    dragHandle(detail);
  });
  onHostEvent("text.action", (_id, detail) => {
    act(detail.action);
  });
  onHostEvent("text.dismiss", () => {
    state.isMenuShown = false;
    render();
  });
}
