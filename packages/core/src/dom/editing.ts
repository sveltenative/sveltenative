import type { SNElement } from "#renderer";
import { document as root } from "#renderer";
import { dispatch, InputEvent, trust } from "#web/events";

const BLOCKS = new Set(
  "address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section table td th tr ul".split(
    " ",
  ),
);
const LEAVES = new Set(["br", "img", "hr", "input", "textarea"]);
const INLINE_STYLES = new Map<
  string,
  { tag: string; tags: Array<string>; inputType: string }
>([
  ["bold", { tag: "b", tags: ["b", "strong"], inputType: "formatBold" }],
  ["italic", { tag: "i", tags: ["i", "em"], inputType: "formatItalic" }],
  ["underline", { tag: "u", tags: ["u"], inputType: "formatUnderline" }],
  [
    "strikethrough",
    { tag: "strike", tags: ["strike", "s"], inputType: "formatStrikeThrough" },
  ],
  ["subscript", { tag: "sub", tags: ["sub"], inputType: "formatSubscript" }],
  [
    "superscript",
    { tag: "sup", tags: ["sup"], inputType: "formatSuperscript" },
  ],
]);

type Point = { node: Node; offset: number };

function page(): Document {
  const value: unknown = root;
  return value as Document;
}

function selected(): Selection {
  const selection = page().getSelection();
  if (selection == null) throw new TypeError("no selection");
  return selection;
}

const editing: { target: SNElement | null } = { target: null };

function isText(node: Node | null | undefined): node is Text {
  return node?.nodeType === 3;
}

function isElement(node: Node | null | undefined): node is Element {
  return node?.nodeType === 1;
}

function tagOf(node: Node | null | undefined): string {
  return isElement(node) ? node.localName : "";
}

function indexOf(node: Node): number {
  let index = 0;
  for (let at = node.previousSibling; at != null; at = at.previousSibling)
    index++;
  return index;
}

function lengthOf(node: Node): number {
  return isText(node) ? node.data.length : node.childNodes.length;
}

function collapse(node: Node, offset: number): void {
  const before = isElement(node) ? node.childNodes.item(offset - 1) : null;
  if (isText(before)) selected().collapse(before, before.data.length);
  else selected().collapse(node, offset);
}

function blockOf(node: Node, host: Element): Element {
  for (
    let at: Node | null = isElement(node) ? node : node.parentNode;
    at != null && at !== host;
    at = at.parentNode
  )
    if (BLOCKS.has(tagOf(at)) && tagOf(at) !== "hr") return at as Element;
  return host;
}

function leavesOf(host: Element): Array<ChildNode> {
  const found: Array<ChildNode> = [];
  const visit = (node: Node): void => {
    for (const child of node.childNodes) {
      if (isText(child)) {
        if (child.data !== "") found.push(child);
      } else if (LEAVES.has(tagOf(child))) found.push(child);
      else visit(child);
    }
  };
  visit(host);
  return found;
}

function leafBefore(host: Element, caret: Range): ChildNode | null {
  let found: ChildNode | null = null;
  for (const leaf of leavesOf(host)) {
    const parent = leaf.parentNode;
    if (parent == null) continue;
    if (caret.comparePoint(parent, indexOf(leaf) + 1) <= 0) found = leaf;
  }
  return found;
}

function leafAfter(host: Element, caret: Range): ChildNode | null {
  for (const leaf of leavesOf(host)) {
    const parent = leaf.parentNode;
    if (parent != null && caret.comparePoint(parent, indexOf(leaf)) >= 0)
      return leaf;
  }
  return null;
}

function hasContent(node: Node): boolean {
  if (isText(node)) return node.data !== "";
  if (LEAVES.has(tagOf(node))) return true;
  for (const child of node.childNodes) if (hasContent(child)) return true;
  return false;
}

function fillEmpty(block: Element, host: Element): void {
  if (block !== host && !hasContent(block))
    block.append(page().createElement("br"));
}

function runFrom(start: ChildNode | null): Array<ChildNode> {
  const run: Array<ChildNode> = [];
  for (
    let at = start;
    at != null && !BLOCKS.has(tagOf(at));
    at = at.nextSibling
  )
    run.push(at);
  return run;
}

function hostChildOf(node: Node, host: Element): ChildNode {
  let at: Node = node;
  while (at.parentNode != null && at.parentNode !== host) at = at.parentNode;
  return at as ChildNode;
}

function mergeBlocks(
  first: Element,
  second: Element,
  join: Node,
  host: Element,
): void {
  const moved =
    second === host ? runFrom(hostChildOf(join, host)) : [...second.childNodes];
  if (first === host) {
    second.replaceWith(...moved);
    return;
  }
  const last = first.lastChild;
  if (tagOf(last) === "br" && moved.some((node) => hasContent(node)))
    last?.remove();
  first.append(...moved);
  if (second !== host) second.remove();
}

export function deleteRange(range: Range, host: Element): Point {
  const startBlock = blockOf(range.startContainer, host);
  const endBlock = blockOf(range.endContainer, host);
  const point = { node: range.startContainer, offset: range.startOffset };
  range.deleteContents();
  if (startBlock !== endBlock && endBlock.isConnected) {
    const join = endBlock.firstChild ?? endBlock;
    mergeBlocks(startBlock, endBlock, join, host);
  }
  return point;
}

function caretAfterDelete(range: Range, host: Element): Point {
  return range.collapsed
    ? { node: range.startContainer, offset: range.startOffset }
    : deleteRange(range, host);
}

function insertAt(point: Point, node: Node): void {
  if (isText(point.node)) {
    const text = point.node;
    if (point.offset === 0) text.before(node);
    else if (point.offset >= text.data.length) text.after(node);
    else text.splitText(point.offset).before(node);
    return;
  }
  point.node.insertBefore(node, point.node.childNodes.item(point.offset));
}

function fireInput(
  host: Element,
  inputType: string,
  data: string | null = null,
): void {
  const event = new InputEvent("input", {
    bubbles: true,
    composed: true,
    inputType,
    data,
  });
  trust(event);
  if (editing.target != null) dispatch(editing.target, event);
}

function selectedTexts(range: Range, host: Element): Array<Text> {
  if (isText(range.endContainer) && range.endOffset < range.endContainer.length)
    range.endContainer.splitText(range.endOffset);
  if (isText(range.startContainer) && range.startOffset > 0) {
    const rest = range.startContainer.splitText(range.startOffset);
    range.setStart(rest, 0);
  }
  const found: Array<Text> = [];
  const visit = (node: Node): void => {
    for (const child of node.childNodes) {
      if (isText(child)) {
        if (child.data !== "" && range.intersectsNode(child)) found.push(child);
      } else visit(child);
    }
  };
  visit(host);
  return found.filter(
    (text) =>
      range.comparePoint(text, 0) >= 0 &&
      range.comparePoint(text, text.data.length) <= 0,
  );
}

function styledBy(
  text: Text,
  tags: Array<string>,
  host: Element,
): Element | null {
  for (
    let at: Node | null = text.parentNode;
    at != null && at !== host;
    at = at.parentNode
  )
    if (tags.includes(tagOf(at))) return at as Element;
  return null;
}

function lift(node: Node, ancestor: Element): void {
  let current = node as ChildNode;
  for (
    let parent = current.parentNode;
    parent != null;
    parent = current.parentNode
  ) {
    if (!isElement(parent)) return;
    const after = parent.cloneNode(false) as Element;
    while (current.nextSibling != null) after.append(current.nextSibling);
    parent.after(current);
    if (after.hasChildNodes()) current.after(after);
    if (!parent.hasChildNodes()) parent.remove();
    if (parent === ancestor) return;
    const wrapper = parent.cloneNode(false) as Element;
    current.replaceWith(wrapper);
    wrapper.append(current);
    current = wrapper;
  }
}

function selectTexts(texts: Array<Text>): void {
  const first = texts[0];
  const last = texts.at(-1);
  if (first == null || last == null) return;
  selected().setBaseAndExtent(first, 0, last, last.data.length);
}

function didWrapTexts(
  range: Range,
  host: Element,
  tags: Array<string>,
  create: () => Element,
): boolean {
  const texts = selectedTexts(range, host);
  if (texts.length === 0) return false;
  const isStyled = texts.every((text) => styledBy(text, tags, host) != null);
  for (const text of texts) {
    if (isStyled) {
      const styled = styledBy(text, tags, host);
      if (styled != null) lift(text, styled);
    } else if (styledBy(text, tags, host) == null) {
      const wrapper = create();
      text.replaceWith(wrapper);
      wrapper.append(text);
    }
  }
  selectTexts(texts);
  return true;
}

export function didDeleteBackward(range: Range, host: Element): boolean {
  if (!range.collapsed) {
    collapseTo(deleteRange(range, host));
    return true;
  }
  const { startContainer: container, startOffset: offset } = range;
  if (isText(container) && offset > 0) {
    const size =
      (container.data.codePointAt(offset - 2) ?? 0) > 0xff_ff ? 2 : 1;
    container.deleteData(offset - size, size);
    collapse(container, offset - size);
    return true;
  }
  const leaf = leafBefore(host, range);
  if (leaf == null) return false;
  const here = blockOf(container, host);
  const there = blockOf(leaf, host);
  if (here !== there) {
    const join = isText(container)
      ? container
      : (container.childNodes[offset] ?? container);
    mergeBlocks(there, here, join, host);
    collapse(...endOf(leaf));
    return true;
  }
  if (isText(leaf)) {
    const size =
      (leaf.data.codePointAt(leaf.data.length - 2) ?? 0) > 0xff_ff ? 2 : 1;
    leaf.deleteData(leaf.data.length - size, size);
    collapse(leaf, leaf.data.length);
    return true;
  }
  const parent = leaf.parentNode;
  const at = indexOf(leaf);
  leaf.remove();
  if (parent != null) collapse(parent, at);
  return true;
}

export function didDeleteForward(range: Range, host: Element): boolean {
  if (!range.collapsed) {
    collapseTo(deleteRange(range, host));
    return true;
  }
  const { startContainer: container, startOffset: offset } = range;
  if (isText(container) && offset < container.data.length) {
    const code = container.data.codePointAt(offset) ?? 0;
    container.deleteData(offset, code > 0xff_ff ? 2 : 1);
    collapse(container, offset);
    return true;
  }
  const leaf = leafAfter(host, range);
  if (leaf == null) return false;
  const here = blockOf(container, host);
  const there = blockOf(leaf, host);
  if (here !== there) {
    mergeBlocks(here, there, leaf, host);
    collapse(container, offset);
    return true;
  }
  if (isText(leaf)) {
    const code = leaf.data.codePointAt(0) ?? 0;
    leaf.deleteData(0, code > 0xff_ff ? 2 : 1);
    collapse(container, offset);
    return true;
  }
  leaf.remove();
  collapse(container, offset);
  return true;
}

function endOf(node: Node): [Node, number] {
  return [node, lengthOf(node)];
}

function collapseTo(point: Point): void {
  collapse(point.node, point.offset);
}

function placeholderOf(node: Node, host: Element): ChildNode | null {
  const block = blockOf(node, host);
  const leaves = leavesOf(block === host ? host : block);
  const [only] = leaves;
  return leaves.length === 1 && tagOf(only) === "br" ? (only ?? null) : null;
}

function isEdge(text: Text, host: Element, isForward: boolean): boolean {
  for (let at: Node = text; at !== host;) {
    const sibling = isForward ? at.nextSibling : at.previousSibling;
    if (sibling != null)
      return tagOf(sibling) === "br" || BLOCKS.has(tagOf(sibling));
    const parent = at.parentNode;
    if (parent == null || BLOCKS.has(tagOf(parent))) return true;
    at = parent;
  }
  return true;
}

function isSpace(character: string | undefined): boolean {
  return character === " " || character === "\u{A0}";
}

function balanceRun(
  characters: Array<string>,
  start: number,
  end: number,
  isLast: boolean,
): void {
  for (let index = end - 1; index >= start; index--)
    characters[index] =
      ((end - 1 - index) % 2 === 0) === isLast ? "\u{A0}" : " ";
}

function rebalance(text: Text, from: number, to: number, host: Element): void {
  const characters = text.data.split("");
  let start = from;
  while (start > 0 && isSpace(characters[start - 1])) start--;
  let end = to;
  while (end < characters.length && isSpace(characters[end])) end++;
  for (let at = start; at < end; at++) {
    if (!isSpace(characters[at])) continue;
    let last = at;
    while (last < end && isSpace(characters[last])) last++;
    const isLast = last === characters.length && isEdge(text, host, true);
    balanceRun(characters, at, last, isLast);
    at = last;
  }
  if (start === 0 && characters[0] === " " && isEdge(text, host, false))
    characters[0] = "\u{A0}";
  const next = characters.join("");
  if (next !== text.data) text.replaceData(0, text.length, next);
}

export function insertText(range: Range, host: Element, value: string): void {
  const point = caretAfterDelete(range, host);
  placeholderOf(point.node, host)?.remove();
  const { node, offset } = point;
  let target: Text;
  let at: number;
  if (isText(node)) {
    target = node;
    at = offset;
  } else {
    const before = node.childNodes[offset - 1] ?? null;
    if (isText(before)) {
      target = before;
      at = before.data.length;
    } else {
      target = page().createTextNode("");
      insertAt(point, target);
      at = 0;
    }
  }
  target.insertData(at, value);
  rebalance(target, at, at + value.length, host);
  collapse(target, at + value.length);
}

export function insertLineBreak(range: Range, host: Element): void {
  const point = caretAfterDelete(range, host);
  const br = page().createElement("br");
  insertAt(point, br);
  const block = blockOf(br, host);
  const next = leafAfterNode(br, host);
  if (next == null || blockOf(next, host) !== block) {
    const extra = page().createElement("br");
    br.after(extra);
    const parent = extra.parentNode;
    if (parent != null) collapse(parent, indexOf(extra));
    return;
  }
  if (isText(next)) collapse(next, 0);
  else if (next.parentNode != null) collapse(next.parentNode, indexOf(next));
}

function leafAfterNode(node: Node, host: Element): Node | null {
  const leaves = leavesOf(host);
  for (const leaf of leaves)
    if ((node.compareDocumentPosition(leaf) & 4) !== 0) return leaf;
  return null;
}

function startOf(block: Node): Point {
  let at = block;
  while (at.firstChild != null && !LEAVES.has(tagOf(at.firstChild)))
    at = at.firstChild;
  return { node: at, offset: 0 };
}

export function insertParagraph(range: Range, host: Element): void {
  const point = caretAfterDelete(range, host);
  const block = blockOf(point.node, host);
  if (block !== host) {
    const after = page().createRange();
    after.setStart(point.node, point.offset);
    after.setEnd(block, block.childNodes.length);
    const moved = after.extractContents();
    const next = block.cloneNode(false) as Element;
    next.append(hasContent(moved) ? moved : page().createElement("br"));
    block.after(next);
    fillEmpty(block, host);
    collapseTo(startOf(next));
    return;
  }
  const child =
    point.node === host
      ? (host.childNodes[point.offset] ?? host.childNodes[point.offset - 1])
      : hostChildOf(point.node, host);
  const div = page().createElement("div");
  if (child == null) {
    div.append(page().createElement("br"));
    host.append(div);
    collapseTo(startOf(div));
    return;
  }
  const run = runFrom(firstOfRun(child));
  const first = run[0];
  const last = run.at(-1);
  if (first == null || last == null) return;
  const before = page().createRange();
  before.setStartBefore(first);
  before.setEnd(point.node, point.offset);
  if (!hasContent(before.cloneContents())) {
    div.append(page().createElement("br"));
    first.before(div);
    collapseTo(point);
    return;
  }
  const after = page().createRange();
  after.setStart(point.node, point.offset);
  after.setEndAfter(last);
  const moved = after.extractContents();
  div.append(hasContent(moved) ? moved : page().createElement("br"));
  const kept = run.findLast((node) => node.isConnected);
  if (kept == null) host.append(div);
  else kept.after(div);
  collapseTo(startOf(div));
}

function firstOfRun(node: ChildNode): ChildNode {
  let at = node;
  while (at.previousSibling != null && !BLOCKS.has(tagOf(at.previousSibling)))
    at = at.previousSibling;
  return at;
}

function caretAtEnd(node: Node, host: Element): Point {
  if (isText(node)) return { node, offset: node.data.length };
  let inner: Node = node;
  while (inner.lastChild != null) inner = inner.lastChild;
  if (isText(inner)) return { node: inner, offset: inner.data.length };
  return { node: node.parentNode ?? host, offset: indexOf(node) + 1 };
}

function insertHTML(range: Range, host: Element, value: string): void {
  const point = caretAfterDelete(range, host);
  const template = page().createElement("template");
  template.innerHTML = value;
  const nodes = [...template.content.childNodes];
  const first = nodes[0];
  const last = nodes.at(-1);
  if (first == null || last == null) return;
  const marker = page().createTextNode("");
  insertAt(point, marker);
  marker.replaceWith(template.content);
  let end = caretAtEnd(last, host);
  if (isText(last) && isText(last.nextSibling)) {
    const next = last.nextSibling;
    last.appendData(next.data);
    next.remove();
  }
  if (isText(first) && isText(first.previousSibling)) {
    const previous = first.previousSibling;
    const shift = previous.data.length;
    previous.appendData(first.data);
    first.remove();
    if (end.node === first)
      end = { node: previous, offset: shift + end.offset };
  }
  collapseTo(end);
}

function insertElement(range: Range, host: Element, element: Element): void {
  const point = caretAfterDelete(range, host);
  insertAt(point, element);
  const parent = element.parentNode;
  if (parent != null) collapse(parent, indexOf(element) + 1);
}

function didTranspose(range: Range, host: Element): boolean {
  const { startContainer: node, startOffset: offset } = range;
  if (offset === 0 || !range.collapsed || !isText(node) || node.data.length < 2)
    return false;
  const at = Math.min(offset, node.data.length - 1);
  const pair = `${node.data[at] ?? ""}${node.data[at - 1] ?? ""}`;
  const before = new InputEvent("beforeinput", {
    bubbles: true,
    cancelable: true,
    composed: true,
    inputType: "insertTranspose",
    data: pair,
  });
  trust(before);
  if (editing.target != null) dispatch(editing.target, before);
  if (before.defaultPrevented) return true;
  node.replaceData(at - 1, 2, pair);
  collapse(node, at + 1);
  fireInput(host, "insertTranspose");
  return true;
}

function link(href: string): Element {
  const element = page().createElement("a");
  element.setAttribute("href", href);
  return element;
}

function didCreateLink(range: Range, host: Element, value: string): boolean {
  if (value === "") return false;
  if (range.collapsed) {
    const element = link(value);
    element.textContent = value;
    insertElement(range, host, element);
  } else {
    const texts = selectedTexts(range, host);
    for (const text of texts) {
      if (styledBy(text, ["a"], host) != null) continue;
      const element = link(value);
      text.replaceWith(element);
      element.append(text);
    }
    selectTexts(texts);
  }
  fireInput(host, "insertLink", value);
  return true;
}

function unlink(range: Range, host: Element): void {
  if (range.collapsed) return;
  const texts = selectedTexts(range, host);
  for (const text of texts) {
    const element = styledBy(text, ["a"], host);
    if (element != null) lift(text, element);
  }
  selectTexts(texts);
  fireInput(host, "");
}

function edited(
  edit: (range: Range, host: Element, value: string) => void,
  inputType: string,
  data: (value: string) => string | null = () => null,
): (range: Range, host: Element, value: string) => boolean {
  return (range, host, value) => {
    edit(range, host, value);
    fireInput(host, inputType, data(value));
    return true;
  };
}

function deleted(
  didDelete: (range: Range, host: Element) => boolean,
  inputType: string,
): (range: Range, host: Element) => boolean {
  return (range, host) => {
    if (didDelete(range, host)) fireInput(host, inputType);
    return true;
  };
}

type Command = (range: Range, host: Element, value: string) => boolean;

const COMMANDS = new Map<string, Command>([
  ["inserttext", edited(insertText, "insertText", (value) => value)],
  ["delete", deleted(didDeleteBackward, "deleteContentBackward")],
  ["forwarddelete", deleted(didDeleteForward, "deleteContentForward")],
  ["insertlinebreak", edited(insertLineBreak, "insertLineBreak")],
  ["insertparagraph", edited(insertParagraph, "insertParagraph")],
  ["inserthtml", edited(insertHTML, "")],
  [
    "inserthorizontalrule",
    edited((range, host) => {
      insertElement(range, host, page().createElement("hr"));
    }, ""),
  ],
  [
    "insertimage",
    (range, host, value) => {
      if (value === "") return false;
      const image = page().createElement("img");
      image.setAttribute("src", value);
      insertElement(range, host, image);
      fireInput(host, "");
      return true;
    },
  ],
  ["createlink", didCreateLink],
  [
    "unlink",
    (range, host) => {
      unlink(range, host);
      return true;
    },
  ],
  ["transpose", didTranspose],
  [
    "selectall",
    (_range, host) => {
      selected().selectAllChildren(host);
      return true;
    },
  ],
  [
    "unselect",
    () => {
      selected().removeAllRanges();
      return true;
    },
  ],
]);

for (const [command, style] of INLINE_STYLES)
  COMMANDS.set(command, (range, host) => {
    if (
      !range.collapsed &&
      didWrapTexts(range, host, style.tags, () =>
        page().createElement(style.tag),
      )
    )
      fireInput(host, style.inputType);
    return true;
  });

export function editContent(
  target: SNElement,
  command: string,
  value: string,
  didCopy: () => boolean,
): boolean | null {
  const host = page().activeElement;
  const selection = page().getSelection();
  if (host == null || selection == null || selection.rangeCount === 0)
    return null;
  const range = selection.getRangeAt(0).cloneRange();
  if (!host.contains(range.commonAncestorContainer)) return null;
  editing.target = target;
  if (command === "cut") {
    if (range.collapsed) return true;
    didCopy();
    collapseTo(deleteRange(range, host));
    fireInput(host, "deleteByCut");
    return true;
  }
  return COMMANDS.get(command)?.(range, host, value) ?? null;
}
