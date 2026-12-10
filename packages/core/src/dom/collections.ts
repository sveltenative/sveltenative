import type { SNParent } from "#renderer";
import {
  document,
  html,
  interfaces,
  nodesOf,
  slots,
  SNDocument,
  SNElement,
} from "#renderer";
import { unsupportedIndex, unsupportedName } from "#web/idl";
import {
  elementCollection,
  HTMLCollection,
  HTMLFormControlsCollection,
  HTMLOptionsCollection,
  NodeList,
  RadioNodeList,
} from "./lists.ts";

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const TOKEN = Symbol("HTMLAllCollection");

function isIndex(key: string | symbol): key is string {
  return typeof key === "string" && /^(?:0|[1-9]\d*)$/.test(key);
}

function* tree(root: SNParent): Generator<SNElement> {
  for (const child of nodesOf(root)) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* tree(child);
  }
}

function Option(...args: Array<unknown>): SNElement {
  const target: unknown = new.target;
  if (target == null)
    throw new TypeError(
      "Failed to construct 'Option': Please use the 'new' operator, this DOM object constructor cannot be called as a function.",
    );
  const [text, value, defaultSelected, selected] = args;
  const option = document.createElement("option");
  if (text !== undefined && String(text) !== "")
    option.textContent = String(text);
  if (value !== undefined) option.setAttribute("value", String(value));
  const isDefault = Boolean(defaultSelected);
  if (isDefault) option.setAttribute("selected", "");
  option.selected = Boolean(selected);
  return option;
}

function liveCollection(
  root: SNParent,
  isMember: (element: SNElement) => boolean,
): HTMLCollection {
  return elementCollection(() =>
    [...tree(root)].filter((element) => isMember(element)),
  );
}

function isHTML(element: SNElement, ...tags: Array<string>): boolean {
  return (
    element.namespaceURI === HTML_NAMESPACE && tags.includes(slots(element).tag)
  );
}

const ALL_NAMED = [
  "a",
  "button",
  "embed",
  "form",
  "frame",
  "frameset",
  "iframe",
  "img",
  "input",
  "map",
  "meta",
  "object",
  "select",
  "textarea",
];
const allNamedCollections = new Map<string, HTMLCollection>();

function everyElement(): Array<SNElement> {
  return [html, ...tree(html)];
}

function isAllNamed(element: SNElement, name: string): boolean {
  return (
    element.getAttribute("id") === name ||
    (isHTML(element, ...ALL_NAMED) && element.getAttribute("name") === name)
  );
}

function allNamed(name: string): SNElement | HTMLCollection | null {
  if (name === "") return null;
  const found = everyElement().filter((element) => isAllNamed(element, name));
  if (found.length < 2) return found[0] ?? null;
  const cached =
    allNamedCollections.get(name) ??
    elementCollection(() =>
      everyElement().filter((element) => isAllNamed(element, name)),
    );
  allNamedCollections.set(name, cached);
  return cached;
}

function allIndexedOrNamed(key: string): SNElement | HTMLCollection | null {
  if (isIndex(key)) return everyElement()[Number(key)] ?? null;
  return allNamed(key);
}

function allSupportedNames(): Array<string> {
  const names = new Set<string>();
  for (const element of everyElement()) {
    const id = element.getAttribute("id") ?? "";
    if (id !== "") names.add(id);
    const name = isHTML(element, ...ALL_NAMED)
      ? (element.getAttribute("name") ?? "")
      : "";
    if (name !== "") names.add(name);
  }
  return [...names];
}

class HTMLAllCollection {
  constructor(token?: symbol) {
    if (token !== TOKEN)
      throw new TypeError(
        "Failed to construct 'HTMLAllCollection': Illegal constructor",
      );
  }

  get length(): number {
    return everyElement().length;
  }

  item(...args: Array<unknown>): SNElement | HTMLCollection | null {
    if (args.length === 0) return null;
    return allIndexedOrNamed(String(args[0]));
  }

  namedItem(...args: Array<unknown>): SNElement | HTMLCollection | null {
    if (args.length === 0)
      throw new TypeError(
        "Failed to execute 'namedItem' on 'HTMLAllCollection': 1 argument required, but only 0 present.",
      );
    return allNamed(String(args[0]));
  }

  *[Symbol.iterator](): IterableIterator<SNElement> {
    yield* everyElement();
  }

  get [Symbol.toStringTag](): string {
    return "HTMLAllCollection";
  }
}

Object.defineProperty(
  Reflect.get(HTMLAllCollection.prototype, "namedItem"),
  "length",
  { value: 1 },
);

function callTarget(): void {}

function allCollection(): HTMLAllCollection {
  const callable = callTarget.bind(null);
  Reflect.deleteProperty(callable, "length");
  Reflect.deleteProperty(callable, "name");
  Object.setPrototypeOf(callable, HTMLAllCollection.prototype);
  if (!(callable instanceof HTMLAllCollection))
    throw new TypeError("HTMLAllCollection could not be created");
  const target = callable;
  const isNamed = (key: string | symbol): key is string =>
    typeof key === "string" &&
    !Reflect.has(target, key) &&
    allNamed(key) != null;
  const proxy: HTMLAllCollection = new Proxy(target, {
    apply(_target, _this, args: Array<unknown>) {
      return proxy.item(...args);
    },
    get(target, key) {
      if (isIndex(key)) return everyElement()[Number(key)];
      if (typeof key === "symbol" || Reflect.has(target, key))
        return Reflect.get(target, key, proxy) as unknown;
      return allNamed(key) ?? undefined;
    },
    has(target, key) {
      if (isIndex(key)) return Number(key) < everyElement().length;
      return Reflect.has(target, key) || isNamed(key);
    },
    set(target, key, value) {
      if (isIndex(key)) throw unsupportedIndex("HTMLAllCollection", key);
      if (isNamed(key)) throw unsupportedName("HTMLAllCollection", key);
      return Reflect.set(target, key, value, proxy);
    },
    deleteProperty(target, key) {
      if (isIndex(key)) {
        if (Number(key) < everyElement().length)
          throw unsupportedIndex("HTMLAllCollection", key, true);
        return true;
      }
      if (isNamed(key)) throw unsupportedName("HTMLAllCollection", key, true);
      return Reflect.deleteProperty(target, key);
    },
    ownKeys(target) {
      return [
        ...everyElement().map((_, index) => String(index)),
        ...allSupportedNames().filter((name) => !Reflect.has(target, name)),
        ...Reflect.ownKeys(target),
      ];
    },
    getOwnPropertyDescriptor(target, key) {
      const own = Reflect.getOwnPropertyDescriptor(target, key);
      if (own != null) return own;
      if (isIndex(key)) {
        const element = everyElement()[Number(key)];
        return element == null
          ? undefined
          : {
              value: element,
              writable: false,
              enumerable: true,
              configurable: true,
            };
      }
      if (!isNamed(key)) return;
      return {
        value: allNamed(key),
        writable: false,
        enumerable: false,
        configurable: true,
      };
    },
  });
  return proxy;
}

export function installCollections(): Record<string, unknown> {
  Object.defineProperty(Option, "prototype", {
    value: interfaces.named("HTMLOptionElement").prototype,
    writable: false,
  });
  const embeds = liveCollection(html, (element) => isHTML(element, "embed"));
  const collections = {
    images: liveCollection(html, (element) => isHTML(element, "img")),
    forms: liveCollection(html, (element) => isHTML(element, "form")),
    links: liveCollection(
      html,
      (element) => isHTML(element, "a", "area") && element.hasAttribute("href"),
    ),
    anchors: liveCollection(
      html,
      (element) => isHTML(element, "a") && element.hasAttribute("name"),
    ),
    scripts: liveCollection(html, (element) => isHTML(element, "script")),
    embeds,
    plugins: embeds,
    applets: liveCollection(html, () => false),
    all: allCollection(),
  };
  for (const [name, collection] of Object.entries(collections))
    Object.defineProperty(SNDocument.prototype, name, {
      configurable: true,
      enumerable: true,
      get: () => collection,
    });
  return {
    HTMLCollection,
    HTMLAllCollection,
    HTMLFormControlsCollection,
    HTMLOptionsCollection,
    NodeList,
    Option,
    RadioNodeList,
  };
}
