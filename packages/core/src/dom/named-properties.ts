import type { SNElement, SNNode } from "#renderer";
import {
  descendants,
  document,
  documentNodes,
  SNElement as Element,
  onFlush,
  slots,
} from "#renderer";
import { elementCollection, tree, treeHooks } from "./lists.ts";

const NAMED_TAGS = new Set(["embed", "form", "iframe", "img", "object"]);

type Named = { elements: Array<SNElement>; frame: SNElement | null };

const index = { version: -1, names: new Map<string, Named>() };
const getters = new Map<string, () => unknown>();
const suspects = new Set<string>();

function namesOf(element: SNElement): Array<string> {
  const { attributes } = slots(element);
  const id = attributes.get("id") ?? "";
  const name = NAMED_TAGS.has(element.localName)
    ? (attributes.get("name") ?? "")
    : "";
  return [id, name].filter((value) => value !== "");
}

function* subtree(element: SNElement): Generator<SNElement> {
  yield element;
  yield* descendants(element);
}

function* documentElements(): Generator<SNElement> {
  for (const node of documentNodes(document))
    if (node instanceof Element) yield* subtree(node);
}

function namedIndex(): Map<string, Named> {
  if (index.version === tree.version) return index.names;
  const names = new Map<string, Named>();
  for (const element of documentElements()) {
    const unique = new Set(namesOf(element));
    for (const name of unique) {
      const named = names.get(name) ?? { elements: [], frame: null };
      names.set(name, named);
      named.elements.push(element);
      if (
        element.localName === "iframe" &&
        element.getAttribute("name") === name
      )
        named.frame ??= element;
    }
  }
  index.version = tree.version;
  index.names = names;
  return names;
}

function namedValue(name: string): unknown {
  const named = namedIndex().get(name);
  if (named == null) return undefined;
  if (named.frame != null) return Reflect.get(named.frame, "contentWindow");
  if (named.elements.length === 1) return named.elements[0];
  return elementCollection(() => namedIndex().get(name)?.elements ?? []);
}

function isOurs(name: string): boolean {
  const getter = getters.get(name);
  return (
    getter != null &&
    Object.getOwnPropertyDescriptor(globalThis, name)?.get === getter
  );
}

function expose(name: string): void {
  if (isOurs(name) || Reflect.has(globalThis, name)) return;
  const get = (): unknown => namedValue(name);
  getters.set(name, get);
  Object.defineProperty(globalThis, name, {
    get,
    set: (value: unknown) => {
      getters.delete(name);
      Object.defineProperty(globalThis, name, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    },
    enumerable: false,
    configurable: true,
  });
}

function isInDocument(node: SNNode): boolean {
  return node.getRootNode() === document;
}

function exposeTree(node: SNNode): void {
  if (!(node instanceof Element) || !isInDocument(node)) return;
  for (const element of subtree(node))
    for (const name of namesOf(element)) expose(name);
}

function suspectTree(node: SNNode): void {
  if (getters.size === 0 || !(node instanceof Element) || !isInDocument(node))
    return;
  for (const element of subtree(node))
    for (const name of namesOf(element)) suspects.add(name);
}

function prune(): void {
  if (suspects.size === 0) return;
  const names = namedIndex();
  for (const name of suspects)
    if (!names.has(name) && isOurs(name)) {
      getters.delete(name);
      Reflect.deleteProperty(globalThis, name);
    }
  suspects.clear();
}

export function installNamedProperties(): void {
  if (treeHooks.attached != null) return;
  treeHooks.attached = exposeTree;
  treeHooks.detaching = suspectTree;
  treeHooks.attribute = (owner, name, previous) => {
    if (!(owner instanceof Element)) return;
    if (previous != null && previous !== "") suspects.add(previous);
    if (name === "name" && !NAMED_TAGS.has(owner.localName)) return;
    if (isInDocument(owner)) for (const next of namesOf(owner)) expose(next);
  };
  onFlush(prune);
  for (const name of namedIndex().keys()) expose(name);
}
