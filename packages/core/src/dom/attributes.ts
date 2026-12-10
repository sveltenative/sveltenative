import { DOMException } from "#web/events";
import { treeChanged } from "./lists.ts";

type Owner = {
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
};

type Binding = { owner: Owner; map: AttributeMap } | { value: string };

const bindings = new WeakMap<Attr, Binding>();

function bindingOf(attribute: Attr): Binding {
  return bindings.get(attribute) ?? { value: "" };
}

function detach(attribute: Attr, value: string): Attr {
  bindings.set(attribute, { value });
  return attribute;
}

const names = new WeakMap<Attr, string>();

function nameOf(attribute: Attr): string {
  const name = names.get(attribute);
  if (name == null) throw new TypeError("Illegal invocation");
  return name;
}

export class Attr {
  constructor(name: string, binding: Binding) {
    names.set(this, name);
    bindings.set(this, binding);
  }

  get name(): string {
    return nameOf(this);
  }

  get localName(): string {
    return nameOf(this);
  }

  get nodeName(): string {
    return nameOf(this);
  }

  get namespaceURI(): null {
    return null;
  }

  get prefix(): null {
    return null;
  }

  get specified(): boolean {
    return true;
  }

  get nodeType(): number {
    return 2;
  }

  get value(): string {
    const binding = bindingOf(this);
    return "map" in binding
      ? (binding.map.get(nameOf(this)) ?? "")
      : binding.value;
  }

  set value(next: string) {
    const binding = bindingOf(this);
    if ("owner" in binding) binding.owner.setAttribute(nameOf(this), next);
    else bindings.set(this, { value: next });
  }

  get nodeValue(): string {
    return this.value;
  }

  get textContent(): string {
    return this.value;
  }

  get ownerElement(): Owner | null {
    const binding = bindingOf(this);
    return "owner" in binding ? binding.owner : null;
  }
}

const stores = new WeakMap<NamedNodeMap, AttributeMap>();

export class AttributeMap {
  readonly names = new Map<string, string>();
  readonly nodes = new Map<string, Attr>();
  readonly owner: Owner;
  facade: NamedNodeMap | null = null;
  watchers: Map<string, () => void> | null = null;

  constructor(owner: Owner) {
    this.owner = owner;
  }

  node(name: string): Attr {
    const found = this.nodes.get(name);
    if (found != null) return found;
    const created = new Attr(name, { owner: this.owner, map: this });
    this.nodes.set(name, created);
    return created;
  }

  get size(): number {
    return this.names.size;
  }

  get(name: string): string | undefined {
    return this.names.get(name);
  }

  has(name: string): boolean {
    return this.names.has(name);
  }

  set(name: string, value: string): this {
    const isNew = !this.names.has(name);
    this.names.set(name, value);
    treeChanged();
    if (isNew && this.facade != null) index(this.facade, this);
    this.watchers?.get(name)?.();
    return this;
  }

  delete(name: string): boolean {
    const value = this.names.get(name);
    if (value == null) return false;
    const before = this.facade == null ? null : [...this.names.keys()];
    this.names.delete(name);
    treeChanged();
    const node = this.nodes.get(name);
    if (node != null) detach(node, value);
    this.nodes.delete(name);
    if (this.facade != null) index(this.facade, this, before);
    this.watchers?.get(name)?.();
    return true;
  }

  clear(): void {
    const before = this.facade == null ? null : [...this.names.keys()];
    for (const [name, node] of this.nodes)
      detach(node, this.names.get(name) ?? "");
    this.names.clear();
    this.nodes.clear();
    treeChanged();
    if (this.facade != null) index(this.facade, this, before);
    const watchers = this.watchers?.values() ?? [];
    for (const watcher of watchers) watcher();
  }

  watch(name: string, watcher: () => void): void {
    this.watchers ??= new Map();
    this.watchers.set(name, watcher);
  }

  keys(): MapIterator<string> {
    return this.names.keys();
  }

  values(): MapIterator<string> {
    return this.names.values();
  }

  entries(): MapIterator<[string, string]> {
    return this.names.entries();
  }

  get facadeMap(): NamedNodeMap {
    if (this.facade == null) {
      const facade: NamedNodeMap = Reflect.construct(
        Object,
        [],
        NamedNodeMap,
      ) as NamedNodeMap;
      stores.set(facade, this);
      this.facade = facade;
      index(facade, this);
    }
    return this.facade;
  }
}

function storeOf(map: NamedNodeMap): AttributeMap {
  const store = stores.get(map);
  if (store == null) throw new TypeError("Illegal constructor");
  return store;
}

function isNamedVisible(name: string): boolean {
  return !/^\d+$/.test(name) && !Reflect.has(NamedNodeMap.prototype, name);
}

function index(
  facade: NamedNodeMap,
  store: AttributeMap,
  before: Array<string> | null = null,
): void {
  const removed = before ?? [];
  for (const name of removed)
    if (!store.names.has(name) && isNamedVisible(name))
      Reflect.deleteProperty(facade, name);
  const current = [...store.names.keys()];
  for (const [position, name] of current.entries()) {
    Object.defineProperty(facade, position, {
      configurable: true,
      enumerable: true,
      get: () => store.node(name),
    });
    if (isNamedVisible(name))
      Object.defineProperty(facade, name, {
        configurable: true,
        enumerable: false,
        get: () => store.node(name),
      });
  }
  for (
    let position = current.length;
    position < (before?.length ?? 0);
    position++
  )
    Reflect.deleteProperty(facade, position);
}

export class NamedNodeMap {
  [index: number]: Attr;

  constructor() {
    throw new TypeError("Illegal constructor");
  }

  get length(): number {
    return storeOf(this).names.size;
  }

  item(index: number): Attr | null {
    const store = storeOf(this);
    const name = [...store.names.keys()][index];
    return name == null ? null : store.node(name);
  }

  getNamedItem(name: string): Attr | null {
    const store = storeOf(this);
    const key = name.toLowerCase();
    return store.names.has(key) ? store.node(key) : null;
  }

  getNamedItemNS(_namespace: string | null, name: string): Attr | null {
    const store = storeOf(this);
    return store.names.has(name) ? store.node(name) : null;
  }

  setNamedItem(attribute: Attr): Attr | null {
    const store = storeOf(this);
    const previous = this.getNamedItem(attribute.name);
    if (previous === attribute) return attribute;
    const value = previous?.value ?? "";
    store.nodes.delete(attribute.name);
    store.owner.setAttribute(attribute.name, attribute.value);
    store.nodes.set(attribute.name, attribute);
    bindings.set(attribute, { owner: store.owner, map: store });
    return previous == null ? null : detach(previous, value);
  }

  setNamedItemNS(attribute: Attr): Attr | null {
    return this.setNamedItem(attribute);
  }

  removeNamedItem(name: string): Attr {
    const found = this.getNamedItem(name);
    if (found == null)
      throw new DOMException(
        `Failed to execute 'removeNamedItem' on 'NamedNodeMap': No item with name '${name}' was found.`,
        "NotFoundError",
      );
    storeOf(this).owner.removeAttribute(found.name);
    return found;
  }

  removeNamedItemNS(_namespace: string | null, name: string): Attr {
    const found = this.getNamedItemNS(_namespace, name);
    if (found == null)
      throw new DOMException(
        `Failed to execute 'removeNamedItemNS' on 'NamedNodeMap': No item with name '${name}' was found.`,
        "NotFoundError",
      );
    storeOf(this).owner.removeAttribute(found.name);
    return found;
  }

  *[Symbol.iterator](): Generator<Attr> {
    const store = storeOf(this);
    for (const name of store.names.keys()) yield store.node(name);
  }
}
