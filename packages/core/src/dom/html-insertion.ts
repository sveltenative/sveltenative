import type { WritableStream } from "web-streams-polyfill";
import type { SNChild, SNFragment, SNNode } from "#renderer";
import {
  createFragment,
  nodeTree,
  parseHTML,
  replaceAll,
  SNCharacterData,
  SNElement,
  SNShadowRoot,
  templateContent,
} from "#renderer";
import { part } from "#web/parts";
import { HTML_NAMESPACE, SVG_NAMESPACE } from "./interfaces.ts";
import { method } from "./node-members.ts";
import { invoke, safeConfig, sanitize, sanitizerConfig } from "./sanitizer.ts";

type Place = "set" | "before" | "after" | "append" | "prepend" | "replaceWith";
type Target = SNElement | SNCharacterData | SNShadowRoot;

const PREFIXES: Record<Place, string> = {
  set: "",
  before: "Before",
  after: "After",
  append: "Append",
  prepend: "Prepend",
  replaceWith: "ReplaceWith",
};

function memberName(place: Place, isSafe: boolean, isStream: boolean): string {
  const unsafe = isSafe ? "" : "Unsafe";
  if (isStream) return `stream${PREFIXES[place]}HTML${unsafe}`;
  return `${place === "set" ? "set" : place}HTML${unsafe}`;
}

function isScript(element: SNElement | null): boolean {
  return (
    element?.localName === "script" &&
    (element.namespaceURI === HTML_NAMESPACE ||
      element.namespaceURI === SVG_NAMESPACE)
  );
}

function contextOf(target: Target, place: Place): SNElement | null {
  if (target instanceof SNShadowRoot) return target.host;
  if (["set", "append", "prepend"].includes(place))
    return target instanceof SNElement ? target : null;
  const parent = nodeTree.parent(target);
  return parent instanceof SNElement ? parent : null;
}

function build(
  target: Target,
  place: Place,
  markup: string,
  options: unknown,
  isSafe: boolean,
  member: string,
): SNFragment {
  const owner =
    target instanceof SNShadowRoot
      ? "ShadowRoot"
      : target instanceof SNElement
        ? "Element"
        : "CharacterData";
  const sanitizer: unknown =
    options != null && typeof options === "object"
      ? Reflect.get(options, "sanitizer")
      : undefined;
  const config = isSafe
    ? safeConfig(sanitizerConfig(sanitizer, member, owner))
    : sanitizer === undefined
      ? null
      : sanitizerConfig(sanitizer, member, owner);
  const context = contextOf(target, place);
  if (isSafe && isScript(context)) return createFragment();
  const fragment = parseHTML(context, markup, "body", !isSafe);
  if (config != null) sanitize(config, fragment);
  return fragment;
}

function containerOf(target: Target): SNNode {
  if (target instanceof SNElement) return templateContent(target) ?? target;
  return target;
}

function place(
  target: Target,
  where: Place,
  fragment: SNFragment,
): Array<SNNode> {
  const nodes: Array<SNNode> = nodeTree.children(fragment);
  const parent = nodeTree.parent(target);
  switch (where) {
    case "set": {
      replaceAll(containerOf(target) as never, [fragment]);
      break;
    }
    case "append": {
      invoke(containerOf(target), "appendChild", fragment);
      break;
    }
    case "prepend": {
      const container = containerOf(target);
      invoke(container, "insertBefore", fragment, nodeTree.first(container));
      break;
    }
    case "before": {
      if (parent != null) invoke(parent, "insertBefore", fragment, target);
      break;
    }
    case "after": {
      if (parent != null)
        invoke(parent, "insertBefore", fragment, nodeTree.next(target));
      break;
    }
    case "replaceWith": {
      if (parent != null) invoke(target, "replaceWith", fragment);
      break;
    }
  }
  return nodes;
}

function streamInto(
  target: Target,
  where: Place,
  options: unknown,
  isSafe: boolean,
  member: string,
): WritableStream<unknown> {
  let buffer = "";
  let inserted: Array<SNNode> = [];
  let anchor: { parent: SNNode; next: SNNode | null } | null = null;
  return new (part("streams").WritableStream)<unknown>({
    write(chunk: unknown): void {
      buffer += String(chunk);
      const fragment = build(target, where, buffer, options, isSafe, member);
      for (const node of inserted) (node as SNChild).remove();
      if (where === "replaceWith") {
        const parent = nodeTree.parent(target) as SNNode | null;
        if (anchor == null && parent != null) {
          anchor = { parent, next: nodeTree.next(target) };
          (target as SNChild).remove();
        }
        if (anchor == null) return;
        inserted = nodeTree.children(fragment);
        invoke(anchor.parent, "insertBefore", fragment, anchor.next);
        return;
      }
      inserted = place(target, where, fragment);
    },
  });
}

function descriptor(
  where: Place,
  isSafe: boolean,
  isStream: boolean,
  owner: string,
): PropertyDescriptor {
  const member = memberName(where, isSafe, isStream);
  if (isStream)
    return method(owner, member, 0, (self: Target, [options]) =>
      streamInto(self, where, options, isSafe, member),
    );
  return method(owner, member, 1, (self: Target, [markup, options]) => {
    if (
      where !== "set" &&
      where !== "append" &&
      where !== "prepend" &&
      nodeTree.parent(self) == null
    )
      return;
    place(
      self,
      where,
      build(self, where, String(markup), options, isSafe, member),
    );
  });
}

function descriptors(
  places: Array<Place>,
  owner: string,
): PropertyDescriptorMap {
  const out: PropertyDescriptorMap = {};
  for (const where of places)
    for (const isSafe of [true, false])
      for (const isStream of [false, true])
        out[memberName(where, isSafe, isStream)] = descriptor(
          where,
          isSafe,
          isStream,
          owner,
        );
  return out;
}

export function installHTMLInsertion(): void {
  Object.defineProperties(
    SNElement.prototype,
    descriptors(
      ["set", "before", "after", "append", "prepend", "replaceWith"],
      "Element",
    ),
  );
  Object.defineProperties(
    SNCharacterData.prototype,
    descriptors(["before", "after", "replaceWith"], "CharacterData"),
  );
  Object.defineProperties(
    SNShadowRoot.prototype,
    descriptors(["set", "append", "prepend"], "ShadowRoot"),
  );
}
