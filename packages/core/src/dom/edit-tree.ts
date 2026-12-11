import type { SNElement } from "#renderer";
import { activeElement, ownerOf } from "#renderer";
import { dispatch, InputEvent, trust } from "#web/events";

export const BLOCKS = new Set(
  "address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section table td th tr ul".split(
    " ",
  ),
);
export const LEAVES = new Set(["br", "img", "hr", "input", "textarea"]);
export type Point = { node: Node; offset: number };

export function page(): Document {
  const value: unknown = ownerOf(activeElement());
  return value as Document;
}

export function selected(): Selection {
  const selection = page().getSelection();
  if (selection == null) throw new TypeError("no selection");
  return selection;
}

export const editing: {
  target: SNElement | null;
  input: { inputType: string; data: string | null } | null;
} = { target: null, input: null };

export function isText(node: Node | null | undefined): node is Text {
  return node?.nodeType === 3;
}

export function isElement(node: Node | null | undefined): node is Element {
  return node?.nodeType === 1;
}

export function tagOf(node: Node | null | undefined): string {
  return isElement(node) ? node.localName : "";
}

export function indexOf(node: Node): number {
  let index = 0;
  for (let at = node.previousSibling; at != null; at = at.previousSibling)
    index++;
  return index;
}

export function lengthOf(node: Node): number {
  return isText(node) ? node.data.length : node.childNodes.length;
}

export function collapse(node: Node, offset: number): void {
  const before = isElement(node) ? node.childNodes.item(offset - 1) : null;
  if (isText(before)) selected().collapse(before, before.data.length);
  else selected().collapse(node, offset);
}

export function blockOf(node: Node, host: Element): Element {
  for (
    let at: Node | null = isElement(node) ? node : node.parentNode;
    at != null && at !== host;
    at = at.parentNode
  )
    if (BLOCKS.has(tagOf(at)) && tagOf(at) !== "hr") return at as Element;
  return host;
}

export function hasContent(node: Node): boolean {
  if (isText(node)) return node.data !== "";
  if (LEAVES.has(tagOf(node))) return true;
  for (const child of node.childNodes) if (hasContent(child)) return true;
  return false;
}

export function fillEmpty(block: Element, host: Element): void {
  if (block !== host && !hasContent(block))
    block.append(page().createElement("br"));
}

export function insertAt(point: Point, node: Node): void {
  if (isText(point.node)) {
    const text = point.node;
    if (point.offset === 0) text.before(node);
    else if (point.offset >= text.data.length) text.after(node);
    else text.splitText(point.offset).before(node);
    return;
  }
  point.node.insertBefore(node, point.node.childNodes.item(point.offset));
}

export function fireInput(
  host: Element,
  inputType: string,
  data: string | null = null,
): void {
  const event = new InputEvent("input", {
    bubbles: true,
    composed: true,
    inputType: editing.input?.inputType ?? inputType,
    data: editing.input == null ? data : editing.input.data,
  });
  trust(event);
  if (editing.target != null) dispatch(editing.target, event);
}

export function selectedTexts(range: Range, host: Element): Array<Text> {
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

export function styledBy(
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

export function lift(node: Node, ancestor: Element): void {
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

export function selectTexts(texts: Array<Text>): void {
  const first = texts[0];
  const last = texts.at(-1);
  if (first == null || last == null) return;
  selected().setBaseAndExtent(first, 0, last, last.data.length);
}

export function didWrapTexts(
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

export function endOf(node: Node): [Node, number] {
  return [node, lengthOf(node)];
}

export function collapseTo(point: Point): void {
  collapse(point.node, point.offset);
}
