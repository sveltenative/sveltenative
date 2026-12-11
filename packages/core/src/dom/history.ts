import { document as root, SNElement } from "#renderer";
import { dispatch, InputEvent, trust } from "#web/events";

export type EditKind = "typing" | "ime" | "compose" | "command";

type Point = [Array<number>, number];
type Mark = { anchor: Point; focus: Point } | null;
type Step = {
  host: Element;
  before: Array<Node>;
  after: Array<Node>;
  undoMark: Mark;
  redoMark: Mark;
  kind: EditKind;
};

const history: {
  undo: Array<Step>;
  redo: Array<Step>;
  open: Step | null;
  last: string;
  isRestoring: boolean;
} = { undo: [], redo: [], open: null, last: "", isRestoring: false };

function page(): Document {
  const value: unknown = root;
  return value as Document;
}

function pathOf(host: Node, node: Node): Array<number> | null {
  const path: Array<number> = [];
  for (let at = node; at !== host;) {
    const parent = at.parentNode;
    if (parent == null) return null;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, at));
    at = parent;
  }
  return path;
}

function nodeAt(host: Node, path: Array<number>): Node | null {
  let at: Node | null = host;
  for (const index of path) at = at?.childNodes[index] ?? null;
  return at;
}

function markOf(host: Element): Mark {
  const selection = page().getSelection();
  const { anchorNode, focusNode } = selection ?? {};
  if (selection == null || anchorNode == null || focusNode == null) return null;
  const anchor = pathOf(host, anchorNode);
  const focus = pathOf(host, focusNode);
  if (anchor == null || focus == null) return null;
  return {
    anchor: [anchor, selection.anchorOffset],
    focus: [focus, selection.focusOffset],
  };
}

function select(host: Element, mark: Mark): void {
  if (mark == null) return;
  const anchor = nodeAt(host, mark.anchor[0]);
  const focus = nodeAt(host, mark.focus[0]);
  if (anchor == null || focus == null) return;
  page()
    .getSelection()
    ?.setBaseAndExtent(anchor, mark.anchor[1], focus, mark.focus[1]);
}

function cloneChildren(host: Element): Array<Node> {
  return Array.from(host.childNodes, (child) => child.cloneNode(true));
}

function restore(host: Element, nodes: Array<Node>): void {
  host.replaceChildren(...nodes.map((node) => node.cloneNode(true)));
}

function isContinuing(host: Element): boolean {
  const step = history.open;
  return (
    step?.host === host &&
    history.undo.at(-1) === step &&
    JSON.stringify(markOf(host)) === history.last
  );
}

function deletionMark(
  step: Step,
  isJoined: boolean,
  mark: Mark,
  deleted: "backward" | "forward",
  now: Mark,
): Mark {
  if (mark == null || now == null) return step.undoMark;
  if (isJoined && step.kind === "typing" && step.undoMark != null)
    return { anchor: step.undoMark.anchor, focus: now.focus };
  return deleted === "backward"
    ? { anchor: mark.focus, focus: now.focus }
    : { anchor: now.anchor, focus: mark.focus };
}

function opened(
  host: Element,
  kind: EditKind,
  before: Array<Node>,
  mark: Mark,
): Step {
  const step: Step = {
    host,
    before,
    after: [],
    undoMark: mark,
    redoMark: null,
    kind,
  };
  history.undo.push(step);
  history.redo = [];
  return step;
}

export function recordEdit<T>(
  host: Element,
  kind: EditKind,
  body: () => T,
  deleted?: "backward" | "forward",
): T {
  if (history.isRestoring) return body();
  const isJoined = kind !== "command" && isContinuing(host);
  const before = isJoined ? [] : cloneChildren(host);
  const mark = markOf(host);
  const html = isJoined ? "" : host.getHTML();
  const result = body();
  if (!isJoined && host.getHTML() === html) return result;
  const step =
    isJoined && history.open != null
      ? history.open
      : opened(host, kind, before, mark);
  if (deleted != null)
    step.undoMark = deletionMark(step, isJoined, mark, deleted, markOf(host));
  const isOpen = kind === "typing" || kind === "compose";
  history.open = isOpen ? step : null;
  history.last = JSON.stringify(markOf(host));
  return result;
}

function fire(host: Element, inputType: string): void {
  const event = new InputEvent("input", {
    bubbles: true,
    composed: true,
    inputType,
  });
  trust(event);
  const target: unknown = host;
  if (target instanceof SNElement) dispatch(target, event);
}

function prune(): void {
  history.undo = history.undo.filter((step) => step.host.isConnected);
  history.redo = history.redo.filter((step) => step.host.isConnected);
}

export function canUndo(): boolean {
  prune();
  return history.undo.length > 0;
}

export function canRedo(): boolean {
  prune();
  return history.redo.length > 0;
}

export function didUndo(): boolean {
  prune();
  const step = history.undo.pop();
  if (step == null) return false;
  history.open = null;
  step.after = cloneChildren(step.host);
  step.redoMark = markOf(step.host);
  history.isRestoring = true;
  restore(step.host, step.before);
  select(step.host, step.undoMark);
  history.isRestoring = false;
  history.redo.push(step);
  fire(step.host, "historyUndo");
  return true;
}

export function didRedo(): boolean {
  prune();
  const step = history.redo.pop();
  if (step == null) return false;
  history.open = null;
  history.isRestoring = true;
  restore(step.host, step.after);
  select(step.host, step.redoMark);
  history.isRestoring = false;
  history.undo.push(step);
  fire(step.host, "historyRedo");
  return true;
}
