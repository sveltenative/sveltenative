import { DOMException } from "#web/events";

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

export class Attr {
  readonly name: string;
  readonly namespaceURI = null;
  readonly prefix = null;
  readonly specified = true;
  readonly nodeType = 2;

  constructor(name: string, binding: Binding) {
    this.name = name;
    bindings.set(this, binding);
  }

  get localName(): string {
    return this.name;
  }

  get nodeName(): string {
    return this.name;
  }

  get value(): string {
    const binding = bindingOf(this);
    return "map" in binding
      ? (binding.map.get(this.name) ?? "")
      : binding.value;
  }

  set value(next: string) {
    const binding = bindingOf(this);
    if ("owner" in binding) binding.owner.setAttribute(this.name, next);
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

export class AttributeMap implements Iterable<Attr> {
  private readonly names = new Map<string, string>();
  private readonly nodes = new Map<string, Attr>();
  private readonly owner: Owner;
  [index: number]: Attr | undefined;

  constructor(owner: Owner) {
    this.owner = owner;
  }

  private reindex(previous: number): void {
    const names = [...this.names.keys()];
    for (const [index, name] of names.entries())
      Object.defineProperty(this, index, {
        configurable: true,
        enumerable: true,
        get: () => this.node(name),
      });
    for (let index = names.length; index < previous; index++)
      Reflect.deleteProperty(this, index);
  }

  private node(name: string): Attr {
    const found = this.nodes.get(name);
    if (found != null) return found;
    const created = new Attr(name, { owner: this.owner, map: this });
    this.nodes.set(name, created);
    return created;
  }

  get size(): number {
    return this.names.size;
  }

  get length(): number {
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
    if (isNew) this.reindex(this.names.size - 1);
    return this;
  }

  delete(name: string): boolean {
    const previous = this.names.size;
    const value = this.names.get(name);
    if (value == null) return false;
    this.names.delete(name);
    const node = this.nodes.get(name);
    if (node != null) detach(node, value);
    this.nodes.delete(name);
    this.reindex(previous);
    return true;
  }

  clear(): void {
    const previous = this.names.size;
    for (const [name, node] of this.nodes)
      detach(node, this.names.get(name) ?? "");
    this.names.clear();
    this.nodes.clear();
    this.reindex(previous);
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

  item(index: number): Attr | null {
    const name = [...this.names.keys()][index];
    return name == null ? null : this.node(name);
  }

  getNamedItem(name: string): Attr | null {
    const key = name.toLowerCase();
    return this.names.has(key) ? this.node(key) : null;
  }

  getNamedItemNS(_namespace: string | null, name: string): Attr | null {
    return this.names.has(name) ? this.node(name) : null;
  }

  setNamedItem(attribute: Attr): Attr | null {
    const previous = this.getNamedItem(attribute.name);
    if (previous === attribute) return attribute;
    const value = previous?.value ?? "";
    this.nodes.delete(attribute.name);
    this.owner.setAttribute(attribute.name, attribute.value);
    this.nodes.set(attribute.name, attribute);
    bindings.set(attribute, { owner: this.owner, map: this });
    return previous == null ? null : detach(previous, value);
  }

  removeNamedItem(name: string): Attr {
    const found = this.getNamedItem(name);
    if (found == null)
      throw new DOMException(
        `Failed to execute 'removeNamedItem' on 'NamedNodeMap': No item with name '${name}' was found.`,
        "NotFoundError",
      );
    this.owner.removeAttribute(found.name);
    return found;
  }

  *[Symbol.iterator](): Generator<Attr> {
    for (const name of this.names.keys()) yield this.node(name);
  }
}
