import type { SNParent } from "#renderer";
import {
  document,
  html,
  nodesOf,
  optionsOf,
  setOptionAt,
  SNElement,
} from "#renderer";

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const TOKEN = Symbol("HTMLCollection");
const sources = new WeakMap<object, () => Array<SNElement>>();
const setters = new WeakMap<object, (index: number, value: unknown) => void>();

function isIndex(key: string | symbol): key is string {
  return typeof key === "string" && /^(?:0|[1-9]\d*)$/.test(key);
}

function listOf(collection: object): Array<SNElement> {
  return sources.get(collection)?.() ?? [];
}

function namedIn(list: Array<SNElement>, name: string): SNElement | null {
  if (name === "") return null;
  for (const element of list) {
    if (
      element.getAttribute("id") === name ||
      (element.namespaceURI === HTML_NAMESPACE &&
        element.getAttribute("name") === name)
    )
      return element;
  }
  return null;
}

function supportedNames(list: Array<SNElement>): Array<string> {
  const names = new Set<string>();
  for (const element of list) {
    const id = element.getAttribute("id") ?? "";
    if (id !== "") names.add(id);
    const name =
      element.namespaceURI === HTML_NAMESPACE
        ? (element.getAttribute("name") ?? "")
        : "";
    if (name !== "") names.add(name);
  }
  return [...names];
}

function required(method: string, count: number): void {
  if (count === 0)
    throw new TypeError(
      `Failed to execute '${method}' on 'HTMLCollection': 1 argument required, but only 0 present.`,
    );
}

export class HTMLCollection {
  constructor(token?: symbol, source?: () => Array<SNElement>) {
    if (token !== TOKEN || source == null)
      throw new TypeError(
        "Failed to construct 'HTMLCollection': Illegal constructor",
      );
    const proxy: HTMLCollection = new Proxy(this, {
      get(target, key) {
        if (isIndex(key)) return listOf(proxy)[Number(key)];
        if (typeof key === "symbol" || Reflect.has(target, key))
          return Reflect.get(target, key, proxy) as unknown;
        return namedIn(listOf(proxy), key) ?? undefined;
      },
      has(target, key) {
        if (isIndex(key)) return Number(key) < listOf(proxy).length;
        if (Reflect.has(target, key)) return true;
        return typeof key === "string" && namedIn(listOf(proxy), key) != null;
      },
      set(target, key, value) {
        if (isIndex(key)) {
          const setter = setters.get(proxy);
          if (setter == null)
            throw new TypeError(
              `Failed to set an indexed property [${key}] on 'HTMLCollection': Indexed property setter is not supported.`,
            );
          setter(Number(key), value);
          return true;
        }
        return Reflect.set(target, key, value, proxy);
      },
      ownKeys(target) {
        const list = listOf(proxy);
        return [
          ...list.map((_, index) => String(index)),
          ...supportedNames(list).filter((name) => !Reflect.has(target, name)),
          ...Reflect.ownKeys(target),
        ];
      },
      getOwnPropertyDescriptor(target, key) {
        const own = Reflect.getOwnPropertyDescriptor(target, key);
        if (own != null) return own;
        const list = listOf(proxy);
        if (isIndex(key)) {
          const element = list[Number(key)];
          return element == null
            ? undefined
            : {
                value: element,
                writable: false,
                enumerable: true,
                configurable: true,
              };
        }
        if (typeof key !== "string" || Reflect.has(target, key)) return;
        const element = namedIn(list, key);
        return element == null
          ? undefined
          : {
              value: element,
              writable: false,
              enumerable: false,
              configurable: true,
            };
      },
    });
    sources.set(proxy, source);
    return proxy;
  }

  get length(): number {
    return listOf(this).length;
  }

  item(...args: Array<unknown>): SNElement | null {
    required("item", args.length);
    const index = Number(args[0]) >>> 0;
    return listOf(this)[index] ?? null;
  }

  namedItem(...args: Array<unknown>): SNElement | null {
    required("namedItem", args.length);
    return namedIn(listOf(this), String(args[0]));
  }

  *[Symbol.iterator](): IterableIterator<SNElement> {
    yield* listOf(this);
  }

  get [Symbol.toStringTag](): string {
    return "HTMLCollection";
  }
}

function* tree(root: SNParent): Generator<SNElement> {
  for (const child of nodesOf(root)) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* tree(child);
  }
}

export function elementCollection(
  source: () => Array<SNElement>,
): HTMLCollection {
  return new HTMLCollection(TOKEN, source);
}

const selects = new WeakMap<object, SNElement>();

function selectOf(collection: object): SNElement {
  const select = selects.get(collection);
  if (select == null) throw new TypeError("Illegal invocation");
  return select;
}

export class HTMLOptionsCollection extends HTMLCollection {
  constructor(token?: symbol, select?: SNElement) {
    if (token !== TOKEN || select == null)
      throw new TypeError(
        "Failed to construct 'HTMLOptionsCollection': Illegal constructor",
      );
    super(TOKEN, () => optionsOf(select));
    selects.set(this, select);
    setters.set(this, (index, value) => {
      setOptionAt(select, index, value);
    });
  }

  override get length(): number {
    return selectOf(this).length;
  }

  override set length(next: number) {
    selectOf(this).length = next;
  }

  get selectedIndex(): number {
    return selectOf(this).selectedIndex;
  }

  set selectedIndex(next: number) {
    selectOf(this).selectedIndex = next;
  }

  add(element: unknown, before: unknown = null): void {
    selectOf(this).add(element, before);
  }

  remove(index: number): void {
    selectOf(this).remove(index);
  }

  override get [Symbol.toStringTag](): string {
    return "HTMLOptionsCollection";
  }
}

export function Option(
  text?: unknown,
  value?: unknown,
  defaultSelected?: unknown,
  selected?: unknown,
): SNElement {
  const option = document.createElement("option");
  if (text !== undefined && String(text) !== "")
    option.textContent = String(text);
  if (value !== undefined) option.setAttribute("value", String(value));
  if (defaultSelected === true) option.setAttribute("selected", "");
  option.selected = selected === true;
  return option;
}

Object.defineProperty(Option, Symbol.hasInstance, {
  value: (value: unknown) =>
    value instanceof SNElement && value.tag === "option",
});

export function optionsCollection(select: SNElement): HTMLCollection {
  return new HTMLOptionsCollection(TOKEN, select);
}

export function liveCollection(
  root: SNParent,
  isMember: (element: SNElement) => boolean,
): HTMLCollection {
  return new HTMLCollection(TOKEN, () =>
    [...tree(root)].filter((element) => isMember(element)),
  );
}

function isHTML(element: SNElement, ...tags: Array<string>): boolean {
  return element.namespaceURI === HTML_NAMESPACE && tags.includes(element.tag);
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
    new HTMLCollection(TOKEN, () =>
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

export class HTMLAllCollection {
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
      if (isIndex(key))
        throw new TypeError(
          `Failed to set an indexed property [${key}] on 'HTMLAllCollection': Indexed property setter is not supported.`,
        );
      return Reflect.set(target, key, value, proxy);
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

export function installCollections(): {
  HTMLCollection: typeof HTMLCollection;
  HTMLAllCollection: typeof HTMLAllCollection;
  HTMLOptionsCollection: typeof HTMLOptionsCollection;
  Option: typeof Option;
} {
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
    Object.defineProperty(document, name, {
      configurable: true,
      get: () => collection,
    });
  return { HTMLCollection, HTMLAllCollection, HTMLOptionsCollection, Option };
}
