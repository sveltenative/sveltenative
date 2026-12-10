import type { DOMRectList } from "#web/geometry";
import { DOMException, Event } from "#web/events";
import { DOMRect, rectList } from "#web/geometry";

const ELEMENT = 1;
const TEXT = 3;
const COMMENT = 8;
const DOCUMENT = 9;
const DOCUMENT_TYPE = 10;
const FRAGMENT = 11;

export type TreeNode = {
  nodeType: number;
  parentNode: TreeNode | null;
  childNodes: ArrayLike<TreeNode> & Iterable<TreeNode>;
  textContent: string | null;
  ownerDocument: TreeDocument | null;
  cloneNode: (isDeep?: boolean) => TreeNode;
  insertBefore: (node: TreeNode, child: TreeNode | null) => TreeNode;
  removeChild: (child: TreeNode) => TreeNode;
  appendChild: (node: TreeNode) => TreeNode;
  dispatchEvent: (event: Event) => boolean;
  getBoundingClientRect?: () => DOMRect;
};
type TreeDocument = TreeNode & {
  createTextNode: (data: string) => TreeNode;
  createDocumentFragment: () => TreeNode;
};
type Point = [TreeNode, number];

const geometry: {
  rects: (parts: Array<Array<number>>) => Array<Array<number>>;
} = { rects: () => [] };

export function onRangeGeometry(
  rects: (parts: Array<Array<number>>) => Array<Array<number>>,
): void {
  geometry.rects = rects;
}

export const selectionHooks: {
  text: (range: Range) => string;
  changed: () => void;
  nodeId: (node: object) => number | null;
} = {
  text: (range) => range.toString(),
  changed: () => {},
  nodeId: () => null,
};

const context: { document: TreeDocument | null } = { document: null };
const liveRanges = new Set<WeakRef<Range>>();

export function attachRangeDocument(document: object): void {
  context.document = document as TreeDocument;
}

function documentOf(node: TreeNode): TreeDocument {
  const owner = node.nodeType === DOCUMENT ? node : node.ownerDocument;
  const document = (owner as TreeDocument | null) ?? context.document;
  if (document == null) throw new Error("the document is not ready");
  return document;
}

function isCharacterData(node: TreeNode): boolean {
  return node.nodeType === TEXT || node.nodeType === COMMENT;
}

function nodeLength(node: TreeNode): number {
  if (node.nodeType === DOCUMENT_TYPE) return 0;
  if (isCharacterData(node)) return (node.textContent ?? "").length;
  return node.childNodes.length;
}

function childIndex(parent: TreeNode, node: object): number {
  let index = 0;
  for (const child of parent.childNodes) {
    if (child === node) return index;
    index += 1;
  }
  return -1;
}

function indexOf(node: TreeNode): number {
  const parent = node.parentNode;
  return parent == null ? 0 : childIndex(parent, node);
}

function rootOf(node: TreeNode): TreeNode {
  let current = node;
  while (current.parentNode != null) current = current.parentNode;
  return current;
}

function isInclusiveAncestor(ancestor: TreeNode, node: TreeNode): boolean {
  let current: TreeNode | null = node;
  while (current != null) {
    if (current === ancestor) return true;
    current = current.parentNode;
  }
  return false;
}

function chain(node: TreeNode): Array<TreeNode> {
  const out: Array<TreeNode> = [];
  let current: TreeNode | null = node;
  while (current != null) {
    out.push(current);
    current = current.parentNode;
  }
  return out.toReversed();
}

function isFollowing(nodeA: TreeNode, nodeB: TreeNode): boolean {
  const pathA = chain(nodeA);
  const pathB = chain(nodeB);
  let depth = 0;
  while (
    depth < pathA.length &&
    depth < pathB.length &&
    pathA[depth] === pathB[depth]
  )
    depth++;
  const branchA = pathA[depth];
  if (branchA == null) return false;
  const branchB = pathB[depth];
  if (branchB == null) return true;
  return indexOf(branchA) > indexOf(branchB);
}

function compare([nodeA, offsetA]: Point, [nodeB, offsetB]: Point): number {
  if (nodeA === nodeB) return Math.sign(offsetA - offsetB);
  if (isFollowing(nodeA, nodeB))
    return -compare([nodeB, offsetB], [nodeA, offsetA]);
  if (isInclusiveAncestor(nodeA, nodeB)) {
    let child = nodeB;
    while (child.parentNode !== nodeA && child.parentNode != null)
      child = child.parentNode;
    if (indexOf(child) < offsetA) return 1;
  }
  return -1;
}

function check(method: string, node: TreeNode, offset: number): void {
  if (node.nodeType === DOCUMENT_TYPE)
    throw new DOMException(
      `Failed to execute '${method}' on 'Range': The node provided is of type 'DocumentType'.`,
      "InvalidNodeTypeError",
    );
  if (offset > nodeLength(node))
    throw new DOMException(
      `Failed to execute '${method}' on 'Range': The offset ${offset} is larger than the node's length (${nodeLength(node)}).`,
      "IndexSizeError",
    );
}

function parentOf(method: string, node: TreeNode): TreeNode {
  const parent = node.parentNode;
  if (parent == null)
    throw new DOMException(
      `Failed to execute '${method}' on 'Range': the given Node has no parent.`,
      "InvalidNodeTypeError",
    );
  return parent;
}

function* following(
  start: TreeNode,
  end: TreeNode | null,
): Generator<TreeNode> {
  let current: TreeNode | null = start;
  while (current != null && current !== end) {
    yield current;
    const first: TreeNode | undefined = current.childNodes[0];
    if (first != null) {
      current = first;
      continue;
    }
    while (current != null) {
      const parent: TreeNode | null = current.parentNode;
      const next: TreeNode | undefined =
        parent?.childNodes[indexOf(current) + 1];
      if (next != null) {
        current = next;
        break;
      }
      current = parent;
    }
  }
}

function setData(node: TreeNode, data: string): void {
  Reflect.set(node, "data", data);
}

export class Range {
  static readonly START_TO_START = 0;
  static readonly START_TO_END = 1;
  static readonly END_TO_END = 2;
  static readonly END_TO_START = 3;
  readonly START_TO_START = 0;
  readonly START_TO_END = 1;
  readonly END_TO_END = 2;
  readonly END_TO_START = 3;
  startContainer: TreeNode;
  startOffset = 0;
  endContainer: TreeNode;
  endOffset = 0;

  constructor() {
    const document = context.document;
    if (document == null) throw new Error("the document is not ready");
    this.startContainer = document;
    this.endContainer = document;
    liveRanges.add(new WeakRef(this));
  }

  private place(side: "start" | "end", node: TreeNode, offset: number): void {
    if (side === "start") {
      this.startContainer = node;
      this.startOffset = offset;
    } else {
      this.endContainer = node;
      this.endOffset = offset;
    }
  }

  private firstNode(): TreeNode {
    const { startContainer, startOffset } = this;
    if (isCharacterData(startContainer)) return startContainer;
    return (
      startContainer.childNodes[startOffset] ??
      this.pastLastNode() ??
      startContainer
    );
  }

  private pastLastNode(): TreeNode | null {
    const { endContainer, endOffset } = this;
    if (!isCharacterData(endContainer)) {
      const child = endContainer.childNodes[endOffset];
      if (child != null) return child;
    }
    let current: TreeNode | null = endContainer;
    while (current != null) {
      const next: TreeNode | undefined =
        current.parentNode?.childNodes[indexOf(current) + 1];
      if (next != null) return next;
      current = current.parentNode;
    }
    return null;
  }

  private isPartial(node: TreeNode): boolean {
    return (
      isInclusiveAncestor(node, this.startContainer) !==
      isInclusiveAncestor(node, this.endContainer)
    );
  }

  private clonePartial(child: TreeNode): TreeNode {
    const { startContainer, startOffset, endContainer, endOffset } = this;
    if (isCharacterData(child)) {
      const clone = child.cloneNode();
      const text = child.textContent ?? "";
      const from = child === startContainer ? startOffset : 0;
      const to = child === endContainer ? endOffset : text.length;
      setData(clone, text.slice(from, to));
      return clone;
    }
    if (!this.isPartial(child)) return child.cloneNode(true);
    const clone = child.cloneNode(false);
    const inner = new Range();
    if (isInclusiveAncestor(child, startContainer))
      inner.setStart(startContainer, startOffset);
    else inner.setStart(child, 0);
    if (isInclusiveAncestor(child, endContainer))
      inner.setEnd(endContainer, endOffset);
    else inner.setEnd(child, nodeLength(child));
    clone.appendChild(inner.cloneContents());
    return clone;
  }

  private extract(isKept: boolean): TreeNode {
    const fragment = isKept
      ? this.cloneContents()
      : documentOf(this.startContainer).createDocumentFragment();
    if (this.collapsed) return fragment;
    const { startContainer, startOffset, endContainer, endOffset } = this;
    if (startContainer === endContainer && isCharacterData(startContainer)) {
      const text = startContainer.textContent ?? "";
      setData(
        startContainer,
        text.slice(0, startOffset) + text.slice(endOffset),
      );
      this.collapse(true);
      return fragment;
    }
    let target: Point = [startContainer, startOffset];
    if (!isInclusiveAncestor(startContainer, endContainer)) {
      let reference = startContainer;
      while (
        reference.parentNode != null &&
        !isInclusiveAncestor(reference.parentNode, endContainer)
      )
        reference = reference.parentNode;
      target = [parentOf("deleteContents", reference), indexOf(reference) + 1];
    }
    const contained = [
      ...following(this.firstNode(), this.pastLastNode()),
    ].filter(
      (node) =>
        this.contains(node) && !this.contains(parentOf("deleteContents", node)),
    );
    if (isCharacterData(startContainer)) {
      setData(
        startContainer,
        (startContainer.textContent ?? "").slice(0, startOffset),
      );
    }
    for (const node of contained) node.parentNode?.removeChild(node);
    if (isCharacterData(endContainer)) {
      setData(endContainer, (endContainer.textContent ?? "").slice(endOffset));
    }
    this.startContainer = target[0];
    this.startOffset = Math.min(target[1], nodeLength(target[0]));
    this.collapse(true);
    return fragment;
  }

  private selectedElements(nodes: Array<TreeNode>): Set<TreeNode> {
    const selected = new Set<TreeNode>();
    for (const node of nodes) {
      if (node.nodeType !== ELEMENT) continue;
      const parent = node.parentNode;
      if (
        (parent != null && selected.has(parent)) ||
        (!isInclusiveAncestor(node, this.startContainer) &&
          !isInclusiveAncestor(node, this.endContainer))
      )
        selected.add(node);
    }
    return selected;
  }

  private geometryParts(): Array<Array<number>> {
    const nodes = [...following(this.firstNode(), this.pastLastNode())];
    const selected = this.selectedElements(nodes);
    const parts: Array<Array<number>> = [];
    for (const node of nodes) {
      const id = selectionHooks.nodeId(node);
      if (id == null) continue;
      const parent = node.parentNode;
      if (
        node.nodeType === ELEMENT &&
        selected.has(node) &&
        (parent == null || !selected.has(parent))
      )
        parts.push([id]);
      else if (node.nodeType === TEXT)
        parts.push([
          id,
          node === this.startContainer ? this.startOffset : 0,
          node === this.endContainer ? this.endOffset : nodeLength(node),
        ]);
    }
    return parts;
  }

  get [Symbol.toStringTag](): string {
    return "Range";
  }

  get collapsed(): boolean {
    return (
      this.startContainer === this.endContainer &&
      this.startOffset === this.endOffset
    );
  }

  get commonAncestorContainer(): TreeNode {
    let container: TreeNode | null = this.startContainer;
    while (
      container != null &&
      !isInclusiveAncestor(container, this.endContainer)
    )
      container = container.parentNode;
    return container ?? this.startContainer;
  }

  setStart(node: TreeNode, offset: number): void {
    check("setStart", node, offset);
    this.startContainer = node;
    this.startOffset = offset;
    if (
      rootOf(node) === rootOf(this.endContainer) &&
      compare([node, offset], [this.endContainer, this.endOffset]) <= 0
    ) {
      return;
    }

    this.endContainer = node;
    this.endOffset = offset;
  }

  setEnd(node: TreeNode, offset: number): void {
    check("setEnd", node, offset);
    this.endContainer = node;
    this.endOffset = offset;
    if (
      rootOf(node) === rootOf(this.startContainer) &&
      compare([node, offset], [this.startContainer, this.startOffset]) >= 0
    ) {
      return;
    }

    this.startContainer = node;
    this.startOffset = offset;
  }

  setStartBefore(node: TreeNode): void {
    this.setStart(parentOf("setStartBefore", node), indexOf(node));
  }

  setStartAfter(node: TreeNode): void {
    this.setStart(parentOf("setStartAfter", node), indexOf(node) + 1);
  }

  setEndBefore(node: TreeNode): void {
    this.setEnd(parentOf("setEndBefore", node), indexOf(node));
  }

  setEndAfter(node: TreeNode): void {
    this.setEnd(parentOf("setEndAfter", node), indexOf(node) + 1);
  }

  collapse(isToStart = false): void {
    if (isToStart) {
      this.endContainer = this.startContainer;
      this.endOffset = this.startOffset;
    } else {
      this.startContainer = this.endContainer;
      this.startOffset = this.endOffset;
    }
  }

  selectNode(node: TreeNode): void {
    const parent = parentOf("selectNode", node);
    const index = indexOf(node);
    this.startContainer = parent;
    this.startOffset = index;
    this.endContainer = parent;
    this.endOffset = index + 1;
  }

  selectNodeContents(node: TreeNode): void {
    check("selectNodeContents", node, 0);
    this.startContainer = node;
    this.startOffset = 0;
    this.endContainer = node;
    this.endOffset = nodeLength(node);
  }

  cloneRange(): Range {
    const range = new Range();
    range.startContainer = this.startContainer;
    range.startOffset = this.startOffset;
    range.endContainer = this.endContainer;
    range.endOffset = this.endOffset;
    return range;
  }

  detach(): void {}

  compareBoundaryPoints(how: number, source: Range): number {
    if (![0, 1, 2, 3].includes(how))
      throw new DOMException(
        "Failed to execute 'compareBoundaryPoints' on 'Range': The comparison method provided must be one of 'START_TO_START', 'START_TO_END', 'END_TO_END', or 'END_TO_START'.",
        "NotSupportedError",
      );
    if (rootOf(this.startContainer) !== rootOf(source.startContainer))
      throw new DOMException(
        "Failed to execute 'compareBoundaryPoints' on 'Range': The source range is in a different document than this range.",
        "WrongDocumentError",
      );
    const ours: Point =
      how === 0 || how === 3
        ? [this.startContainer, this.startOffset]
        : [this.endContainer, this.endOffset];
    const theirs: Point =
      how === 0 || how === 1
        ? [source.startContainer, source.startOffset]
        : [source.endContainer, source.endOffset];
    return compare(ours, theirs);
  }

  comparePoint(node: TreeNode, offset: number): number {
    if (rootOf(node) !== rootOf(this.startContainer))
      throw new DOMException(
        "Failed to execute 'comparePoint' on 'Range': The node provided and the Range are not in the same tree.",
        "WrongDocumentError",
      );
    check("comparePoint", node, offset);
    if (compare([node, offset], [this.startContainer, this.startOffset]) < 0)
      return -1;
    if (compare([node, offset], [this.endContainer, this.endOffset]) > 0)
      return 1;
    return 0;
  }

  isPointInRange(node: TreeNode, offset: number): boolean {
    if (rootOf(node) !== rootOf(this.startContainer)) return false;
    check("isPointInRange", node, offset);
    return this.comparePoint(node, offset) === 0;
  }

  intersectsNode(node: TreeNode): boolean {
    if (rootOf(node) !== rootOf(this.startContainer)) return false;
    const parent = node.parentNode;
    if (parent == null) return true;
    const index = indexOf(node);
    return (
      compare([parent, index], [this.endContainer, this.endOffset]) < 0 &&
      compare([parent, index + 1], [this.startContainer, this.startOffset]) > 0
    );
  }

  toString(): string {
    const { startContainer, startOffset, endContainer, endOffset } = this;
    if (startContainer === endContainer && startContainer.nodeType === TEXT)
      return (startContainer.textContent ?? "").slice(startOffset, endOffset);
    let out =
      startContainer.nodeType === TEXT
        ? (startContainer.textContent ?? "").slice(startOffset)
        : "";
    for (const node of following(this.firstNode(), this.pastLastNode())) {
      if (node === startContainer || node.nodeType !== TEXT) continue;
      if (node === endContainer) break;
      if (this.contains(node)) out += node.textContent ?? "";
    }
    if (endContainer.nodeType === TEXT)
      out += (endContainer.textContent ?? "").slice(0, endOffset);
    return out;
  }

  deleteContents(): void {
    this.extract(false);
  }

  extractContents(): TreeNode {
    return this.extract(true);
  }

  cloneContents(): TreeNode {
    const fragment = documentOf(this.startContainer).createDocumentFragment();
    if (this.collapsed) return fragment;
    const { startContainer, startOffset, endContainer, endOffset } = this;
    if (startContainer === endContainer && isCharacterData(startContainer)) {
      const clone = startContainer.cloneNode();
      setData(
        clone,
        (startContainer.textContent ?? "").slice(startOffset, endOffset),
      );
      fragment.appendChild(clone);
      return fragment;
    }
    for (const child of this.commonAncestorContainer.childNodes) {
      if (!this.intersectsNode(child)) continue;
      fragment.appendChild(this.clonePartial(child));
    }
    return fragment;
  }

  insertNode(node: TreeNode): void {
    const { startContainer, startOffset } = this;
    if (
      startContainer.nodeType === COMMENT ||
      isInclusiveAncestor(node, startContainer)
    )
      throw new DOMException(
        "Failed to execute 'insertNode' on 'Range': The new child element contains the parent.",
        "HierarchyRequestError",
      );
    let parent: TreeNode;
    let reference: TreeNode | null;
    if (startContainer.nodeType === TEXT) {
      parent = parentOf("insertNode", startContainer);
      reference = Reflect.apply(
        Reflect.get(startContainer, "splitText") as (
          offset: number,
        ) => TreeNode,
        startContainer,
        [startOffset],
      );
    } else {
      parent = startContainer;
      reference = startContainer.childNodes[startOffset] ?? null;
    }
    const isCollapsed = this.collapsed;
    const index =
      reference == null ? parent.childNodes.length : indexOf(reference);
    const count = node.nodeType === FRAGMENT ? node.childNodes.length : 1;
    parent.insertBefore(node, reference);
    if (!isCollapsed) {
      return;
    }

    this.endContainer = parent;
    this.endOffset = index + count;
  }

  surroundContents(parent: TreeNode): void {
    for (const node of following(this.firstNode(), this.pastLastNode()))
      if (node.nodeType !== TEXT && this.isPartial(node))
        throw new DOMException(
          "Failed to execute 'surroundContents' on 'Range': The Range has partially selected a non-Text node.",
          "InvalidStateError",
        );
    const contents = this.extractContents();
    for (
      let first = parent.childNodes[0];
      first != null;
      first = parent.childNodes[0]
    )
      parent.removeChild(first);
    this.insertNode(parent);
    parent.appendChild(contents);
    this.selectNode(parent);
  }

  getBoundingClientRect(): DOMRect {
    const [first, ...rest] = this.getClientRects();
    if (first == null) return new DOMRect();
    let { left, top, right, bottom } = first;
    for (const rect of rest) {
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }
    return new DOMRect(left, top, right - left, bottom - top);
  }

  getClientRects(): DOMRectList {
    const parts = this.geometryParts();
    const out: Array<DOMRect> = [];
    if (parts.length === 0) return rectList(out);
    for (const values of geometry.rects(parts))
      for (let index = 0; index + 3 < values.length; index += 4)
        out.push(
          new DOMRect(
            values[index] ?? 0,
            values[index + 1] ?? 0,
            values[index + 2] ?? 0,
            values[index + 3] ?? 0,
          ),
        );
    return rectList(out);
  }

  contains(node: TreeNode): boolean {
    const parent = node.parentNode;
    if (parent == null) return false;
    const index = indexOf(node);
    return (
      compare([parent, index], [this.startContainer, this.startOffset]) >= 0 &&
      compare([parent, index + 1], [this.endContainer, this.endOffset]) <= 0
    );
  }

  removed(node: TreeNode, parent: TreeNode, index: number): void {
    for (const side of ["start", "end"] as const) {
      const container =
        side === "start" ? this.startContainer : this.endContainer;
      const offset = side === "start" ? this.startOffset : this.endOffset;
      if (isInclusiveAncestor(node, container)) this.place(side, parent, index);
      else if (container === parent && offset > index)
        this.place(side, parent, offset - 1);
    }
  }

  inserted(parent: TreeNode, index: number, count: number): void {
    if (this.startContainer === parent && this.startOffset > index)
      this.startOffset += count;
    if (this.endContainer === parent && this.endOffset > index)
      this.endOffset += count;
  }

  replaced(
    node: TreeNode,
    offset: number,
    count: number,
    length: number,
  ): void {
    for (const side of ["start", "end"] as const) {
      const [container, at] = boundaryOf(this, side);
      if (container !== node || at <= offset) continue;
      this.place(
        side,
        node,
        at > offset + count ? at + length - count : offset,
      );
    }
  }

  moved(
    from: TreeNode,
    into: TreeNode,
    offset: number,
    shift: number,
    parent: TreeNode | null,
    index: number,
    isSplit: boolean,
  ): void {
    for (const side of ["start", "end"] as const) {
      const [container, at] = boundaryOf(this, side);
      if (container === from && at > offset) this.place(side, into, at + shift);
      else if (container === parent && at === index)
        this.place(side, isSplit ? parent : into, isSplit ? at + 1 : shift);
    }
  }
}

export class CaretPosition {
  readonly offsetNode: TreeNode;
  readonly offset: number;

  constructor(offsetNode: TreeNode, offset: number) {
    this.offsetNode = offsetNode;
    this.offset = offset;
  }

  getClientRect(): DOMRect {
    const range = new Range();
    range.setStart(this.offsetNode, this.offset);
    return range.getBoundingClientRect();
  }

  get [Symbol.toStringTag](): string {
    return "CaretPosition";
  }
}

function boundaryOf(range: Range, side: "start" | "end"): [TreeNode, number] {
  return side === "start"
    ? [range.startContainer, range.startOffset]
    : [range.endContainer, range.endOffset];
}

function* ranges(): Generator<Range> {
  for (const reference of liveRanges) {
    const range = reference.deref();
    if (range == null) liveRanges.delete(reference);
    else yield range;
  }
}

export function rangesRemoving(child: object, from: object): void {
  if (liveRanges.size === 0) return;
  const node = child as TreeNode;
  const parent = from as TreeNode;
  const index = childIndex(parent, node);
  for (const range of ranges()) range.removed(node, parent, index);
}

export function rangesInserted(child: object, into: object): void {
  if (liveRanges.size === 0) return;
  const node = child as TreeNode;
  const parent = into as TreeNode;
  const index = childIndex(parent, node);
  for (const range of ranges()) range.inserted(parent, index, 1);
}

export function rangesReplaced(
  node: object,
  offset: number,
  count: number,
  length: number,
): void {
  if (liveRanges.size === 0) return;
  for (const range of ranges())
    range.replaced(node as TreeNode, offset, count, length);
}

export function rangesSplit(
  node: object,
  created: object,
  offset: number,
  parent: object | null,
  index: number,
): void {
  if (liveRanges.size === 0) return;
  for (const range of ranges())
    range.moved(
      node as TreeNode,
      created as TreeNode,
      offset,
      -offset,
      parent as TreeNode | null,
      index + 1,
      true,
    );
}

export function rangesMerged(
  node: object,
  into: object,
  length: number,
  parent: object | null,
  index: number,
): void {
  if (liveRanges.size === 0) return;
  for (const range of ranges())
    range.moved(
      node as TreeNode,
      into as TreeNode,
      -1,
      length,
      parent as TreeNode | null,
      index,
      false,
    );
}

type EventSink = { dispatchEvent: (event: Event) => boolean };
export type TextControl = EventSink & {
  value: string;
  parentNode: object | null;
};

type ControlSelection = { start: number; end: number; direction: string };

const controls = new WeakMap<TextControl, ControlSelection>();
const pendingChanges = new Set<EventSink>();
const syncs: { push: (control: TextControl, state: ControlSelection) => void } =
  { push: () => {} };

export function onControlSelection(
  push: (control: TextControl, state: ControlSelection) => void,
): void {
  syncs.push = push;
}

export function queueSelectionChange(target: EventSink): void {
  if (pendingChanges.has(target)) return;
  pendingChanges.add(target);
  setTimeout(() => {
    pendingChanges.delete(target);
    target.dispatchEvent(new Event("selectionchange", { bubbles: true }));
  }, 0);
}

function queueSelect(target: EventSink): void {
  setTimeout(() => {
    target.dispatchEvent(new Event("select", { bubbles: true }));
  }, 0);
}

export function controlSelection(control: TextControl): ControlSelection {
  const state = controls.get(control) ?? {
    start: 0,
    end: 0,
    direction: "none",
  };
  const length = control.value.length;
  if (state.end > length) {
    state.end = length;
    state.start = Math.min(state.start, length);
  }
  controls.set(control, state);
  return state;
}

export function directionOf(anchor: number, focus: number): string {
  if (anchor === focus) return "none";
  return anchor < focus ? "forward" : "backward";
}

export function selectControl(
  control: TextControl,
  start: number,
  end: number,
  direction: string,
  { isSelectFired = true, isPushed = true, isForced = false } = {},
): void {
  const length = control.value.length;
  const to = Math.min(Math.max(0, end), length);
  const from = Math.min(Math.max(0, start), to);
  const way =
    direction === "forward" || direction === "backward" ? direction : "none";
  const state = controlSelection(control);
  if (
    !isForced &&
    state.start === from &&
    state.end === to &&
    state.direction === way
  )
    return;
  state.start = from;
  state.end = to;
  state.direction = way;
  queueSelectionChange(control);
  if (isSelectFired) queueSelect(control);
  if (isPushed) syncs.push(control, state);
}

export function moveCaretToEnd(control: TextControl): void {
  const length = control.value.length;
  const state = { start: length, end: length, direction: "none" };
  controls.set(control, state);
  syncs.push(control, state);
}

export function selectedText(control: TextControl): string {
  const { start, end } = controlSelection(control);
  return control.value.slice(start, end);
}

const userSelection: {
  apply: (
    selection: Selection,
    range: Range | null,
    isDirectional: boolean,
    isBackward: boolean,
  ) => void;
} = { apply: () => {} };

export function selectByUser(
  selection: Selection,
  range: Range | null,
  isDirectional: boolean,
  isBackward: boolean,
): void {
  userSelection.apply(selection, range, isDirectional, isBackward);
}

export class Selection {
  static {
    userSelection.apply = (selection, range, isDirectional, isBackward) => {
      selection.set(range, isBackward, isDirectional);
    };
  }

  private range: Range | null = null;
  private isBackward = false;
  private isDirectional = true;
  private readonly focused: () => TextControl | null;

  constructor(focused: () => TextControl | null) {
    this.focused = focused;
  }

  private current(): Range | null {
    const control = this.focused();
    if (control == null) return this.range;
    const range = new Range();
    const parent = control.parentNode as TreeNode | null;
    if (parent != null) range.setStart(parent, childIndex(parent, control));
    return range;
  }

  private anchor(): Point | null {
    const range = this.current();
    if (range == null) return null;
    return this.isBackward && this.focused() == null
      ? [range.endContainer, range.endOffset]
      : [range.startContainer, range.startOffset];
  }

  private focusPoint(): Point | null {
    const range = this.current();
    if (range == null) return null;
    if (this.focused() != null)
      return [range.startContainer, range.startOffset];
    return this.isBackward
      ? [range.startContainer, range.startOffset]
      : [range.endContainer, range.endOffset];
  }

  private required(method: string, message = "there is no selection."): Range {
    if (this.range == null)
      throw new DOMException(
        `Failed to execute '${method}' on 'Selection': ${message}`,
        "InvalidStateError",
      );
    return this.range;
  }

  private bounded(method: string, node: TreeNode, offset: number): void {
    if (offset > nodeLength(node))
      throw new DOMException(
        `Failed to execute '${method}' on 'Selection': The offset ${offset} is larger than the node's length (${nodeLength(node)}).`,
        "IndexSizeError",
      );
  }

  private place(method: string, node: TreeNode | null, offset: number): void {
    if (node == null) {
      this.removeAllRanges();
      return;
    }
    this.bounded(method, node, offset);
    const range = new Range();
    range.setStart(node, offset);
    this.set(range, false);
  }

  private set(
    range: Range | null,
    isBackward: boolean,
    isDirectional = true,
  ): void {
    this.range = range;
    this.isBackward = isBackward;
    this.isDirectional = isDirectional;
    if (context.document != null) queueSelectionChange(context.document);
    selectionHooks.changed();
  }

  get rangeCount(): number {
    return this.focused() != null || this.range != null ? 1 : 0;
  }

  get type(): string {
    const control = this.focused();
    if (control != null) return "Range";
    if (this.range == null) return "None";
    return this.range.collapsed ? "Caret" : "Range";
  }

  get isCollapsed(): boolean {
    return this.focused() != null || (this.range?.collapsed ?? true);
  }

  get direction(): string {
    if (this.range == null || this.range.collapsed || !this.isDirectional)
      return "none";
    return this.isBackward ? "backward" : "forward";
  }

  get anchorNode(): TreeNode | null {
    return this.anchor()?.[0] ?? null;
  }

  get anchorOffset(): number {
    return this.anchor()?.[1] ?? 0;
  }

  get focusNode(): TreeNode | null {
    return this.focusPoint()?.[0] ?? null;
  }

  get focusOffset(): number {
    return this.focusPoint()?.[1] ?? 0;
  }

  getRangeAt(index: number): Range {
    const range = this.current();
    if (index !== 0 || range == null)
      throw new DOMException(
        `Failed to execute 'getRangeAt' on 'Selection': ${index} is not a valid index.`,
        "IndexSizeError",
      );
    return range;
  }

  addRange(range: Range): void {
    if (this.range != null) return;
    this.set(range, false);
  }

  removeRange(range: Range): void {
    if (range !== this.range)
      throw new DOMException(
        "Failed to execute 'removeRange' on 'Selection': Range not found.",
        "NotFoundError",
      );
    this.set(null, false);
  }

  removeAllRanges(): void {
    if (this.range != null) this.set(null, false);
  }

  empty(): void {
    this.removeAllRanges();
  }

  collapse(node: TreeNode | null, offset = 0): void {
    this.place("collapse", node, offset);
  }

  setPosition(node: TreeNode | null, offset = 0): void {
    this.place("setPosition", node, offset);
  }

  collapseToStart(): void {
    const range = this.required("collapseToStart");
    this.collapse(range.startContainer, range.startOffset);
  }

  collapseToEnd(): void {
    const range = this.required("collapseToEnd");
    this.collapse(range.endContainer, range.endOffset);
  }

  extend(node: TreeNode, offset = 0): void {
    const range = this.required(
      "extend",
      "This Selection object doesn't have any Ranges.",
    );
    const anchor: Point = this.isBackward
      ? [range.endContainer, range.endOffset]
      : [range.startContainer, range.startOffset];
    const next = new Range();
    if (compare(anchor, [node, offset]) <= 0) {
      next.setStart(anchor[0], anchor[1]);
      next.setEnd(node, offset);
      this.set(next, false);
    } else {
      next.setStart(node, offset);
      next.setEnd(anchor[0], anchor[1]);
      this.set(next, true);
    }
  }

  setBaseAndExtent(
    anchorNode: TreeNode,
    anchorOffset: number,
    focusNode: TreeNode,
    focusOffset: number,
  ): void {
    this.bounded("setBaseAndExtent", anchorNode, anchorOffset);
    this.bounded("setBaseAndExtent", focusNode, focusOffset);
    this.collapse(anchorNode, anchorOffset);
    this.extend(focusNode, focusOffset);
  }

  selectAllChildren(node: TreeNode): void {
    const range = new Range();
    range.selectNodeContents(node);
    this.set(range, false);
  }

  deleteFromDocument(): void {
    this.range?.deleteContents();
  }

  containsNode(node: TreeNode, isPartialAllowed = false): boolean {
    const range = this.range;
    if (range == null) return false;
    if (isPartialAllowed) return range.intersectsNode(node);
    return range.contains(node);
  }

  toString(): string {
    const control = this.focused();
    if (control != null) return selectedText(control);
    return this.range == null ? "" : selectionHooks.text(this.range);
  }

  get [Symbol.toStringTag](): string {
    return "Selection";
  }
}
