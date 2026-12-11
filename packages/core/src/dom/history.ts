import type { Change } from "#renderer";
import { journal, document as root, SNElement } from "#renderer";
import { dispatch, InputEvent, trust } from "#web/events";
import { isContentEditable } from "./document-members.ts";

export type EditKind = "typing" | "ime" | "compose" | "command";

type Point = [Node, number];
type Mark = { anchor: Point; focus: Point } | null;
type Step = {
  host: Element;
  changes: Array<Change>;
  undoMark: Mark;
  redoMark: Mark;
  kind: EditKind;
};

const history: {
  undo: Array<Step>;
  redo: Array<Step>;
  open: Step | null;
  last: Mark;
} = { undo: [], redo: [], open: null, last: null };

function page(): Document {
  const value: unknown = root;
  return value as Document;
}

function asNode(value: object): Node {
  const node: unknown = value;
  return node as Node;
}

function markOf(host: Element): Mark {
  const selection = page().getSelection();
  const { anchorNode, focusNode } = selection ?? {};
  if (
    selection == null ||
    anchorNode == null ||
    focusNode == null ||
    !host.contains(anchorNode) ||
    !host.contains(focusNode)
  )
    return null;
  return {
    anchor: [anchorNode, selection.anchorOffset],
    focus: [focusNode, selection.focusOffset],
  };
}

function isSameMark(a: Mark, b: Mark): boolean {
  if (a == null || b == null) return false;
  const other = [...b.anchor, ...b.focus];
  return [...a.anchor, ...a.focus].every(
    (part, index) => part === other[index],
  );
}

function select(host: Element, mark: Mark): void {
  if (mark == null) return;
  const [anchor, anchorOffset] = mark.anchor;
  const [focus, focusOffset] = mark.focus;
  if (!host.contains(anchor) || !host.contains(focus)) return;
  page()
    .getSelection()
    ?.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset);
}

function isEditable(parent: unknown): boolean {
  return (
    parent instanceof SNElement &&
    parent.isConnected &&
    isContentEditable(parent)
  );
}

function place(change: Extract<Change, { kind: "tree" }>): void {
  const { node, parent, next } = change;
  if (!isEditable(parent)) return;
  if (next != null && next.parentNode !== parent) return;
  asNode(parent).insertBefore(asNode(node), next == null ? null : asNode(next));
}

function take(change: Extract<Change, { kind: "tree" }>): void {
  const { node, parent } = change;
  const child: unknown = node;
  if (node.parentNode === parent && isEditable(parent))
    (child as ChildNode).remove();
}

function splice(
  change: Extract<Change, { kind: "text" }>,
  removed: string,
  added: string,
): void {
  const { node, offset } = change;
  if (!isEditable(node.parentNode) || offset > node.length) return;
  const text: unknown = node;
  (text as CharacterData).replaceData(offset, removed.length, added);
}

function writeAttribute(
  element: Element,
  name: string,
  value: string | null,
): void {
  if (value == null) {
    element.removeAttribute(name);
    return;
  }
  element.setAttribute(name, value);
}

function apply(change: Change, isForward: boolean): void {
  switch (change.kind) {
    case "tree": {
      if (change.isInsert === isForward) place(change);
      else take(change);
      return;
    }
    case "text": {
      if (isForward) splice(change, change.removed, change.added);
      else splice(change, change.added, change.removed);
      return;
    }
    case "attribute": {
      const element: unknown = change.element;
      writeAttribute(
        element as Element,
        change.name,
        isForward ? change.value : change.old,
      );
    }
  }
}

function isContinuing(host: Element): boolean {
  const step = history.open;
  return (
    step?.host === host &&
    history.undo.at(-1) === step &&
    isSameMark(markOf(host), history.last)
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
  changes: Array<Change>,
  mark: Mark,
): Step {
  const step: Step = { host, changes, undoMark: mark, redoMark: null, kind };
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
  if (journal.log != null) return body();
  const isJoined = kind !== "command" && isContinuing(host);
  const mark = markOf(host);
  const html = isJoined ? "" : host.getHTML();
  const changes: Array<Change> = [];
  journal.log = changes;
  let result: T;
  try {
    result = body();
  } finally {
    journal.log = null;
  }
  if (changes.length === 0 || (!isJoined && host.getHTML() === html))
    return result;
  const step =
    isJoined && history.open != null
      ? history.open
      : opened(host, kind, [], mark);
  step.changes.push(...changes);
  if (deleted != null)
    step.undoMark = deletionMark(step, isJoined, mark, deleted, markOf(host));
  const isOpen = kind === "typing" || kind === "compose";
  history.open = isOpen ? step : null;
  history.last = markOf(host);
  step.redoMark = history.last;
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
  for (const change of step.changes.toReversed()) apply(change, false);
  select(step.host, step.undoMark);
  history.redo.push(step);
  fire(step.host, "historyUndo");
  return true;
}

export function didRedo(): boolean {
  prune();
  const step = history.redo.pop();
  if (step == null) return false;
  history.open = null;
  for (const change of step.changes) apply(change, true);
  select(step.host, step.redoMark);
  history.undo.push(step);
  fire(step.host, "historyRedo");
  return true;
}
