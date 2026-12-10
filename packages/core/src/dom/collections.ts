import type { SNParent } from "#renderer";
import { document, html, SNElement } from "#renderer";

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const TOKEN = Symbol("HTMLCollection");
const sources = new WeakMap<object, () => Array<SNElement>>();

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
        if (isIndex(key))
          throw new TypeError(
            `Failed to set an indexed property [${key}] on 'HTMLCollection': Indexed property setter is not supported.`,
          );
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
  for (const child of root.nodes()) {
    if (!(child instanceof SNElement)) continue;
    yield child;
    yield* tree(child);
  }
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

export function installCollections(): {
  HTMLCollection: typeof HTMLCollection;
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
  };
  for (const [name, collection] of Object.entries(collections))
    Object.defineProperty(document, name, {
      configurable: true,
      get: () => collection,
    });
  return { HTMLCollection };
}
