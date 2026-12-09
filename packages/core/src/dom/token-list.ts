import { DOMException } from "#web/events";

type Owner = {
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
};

function invalid(token: string): void {
  if (token === "")
    throw new DOMException(
      "The token provided must not be empty.",
      "SyntaxError",
    );
  if (/\s/.test(token))
    throw new DOMException(
      `The token provided ('${token}') contains HTML space characters, which are not valid in tokens.`,
      "InvalidCharacterError",
    );
}

export class DOMTokenList {
  private readonly owner: Owner;
  private readonly attribute: string;

  constructor(owner: Owner, attribute: string) {
    this.owner = owner;
    this.attribute = attribute;
  }

  private tokens(): Array<string> {
    const value = this.owner.getAttribute(this.attribute) ?? "";
    return [
      ...new Set(value.split(/[\t\n\f\r ]+/).filter((token) => token !== "")),
    ];
  }

  private write(tokens: Array<string>): void {
    this.owner.setAttribute(this.attribute, tokens.join(" "));
  }

  get length(): number {
    return this.tokens().length;
  }

  get value(): string {
    return this.owner.getAttribute(this.attribute) ?? "";
  }

  set value(value: string) {
    this.owner.setAttribute(this.attribute, value);
  }

  item(index: number): string | null {
    return this.tokens()[index] ?? null;
  }

  contains(token: string): boolean {
    return this.tokens().includes(token);
  }

  add(...tokens: Array<string>): void {
    for (const token of tokens) invalid(token);
    const list = this.tokens();
    for (const token of tokens) if (!list.includes(token)) list.push(token);
    this.write(list);
  }

  remove(...tokens: Array<string>): void {
    for (const token of tokens) invalid(token);
    if (this.owner.getAttribute(this.attribute) == null) return;
    this.write(this.tokens().filter((token) => !tokens.includes(token)));
  }

  toggle(token: string, isForced?: boolean): boolean {
    invalid(token);
    const isHas = this.contains(token);
    if (isHas && isForced !== true) {
      this.remove(token);
      return false;
    }
    if (!isHas && isForced !== false) {
      this.add(token);
      return true;
    }
    return isHas;
  }

  replace(token: string, next: string): boolean {
    invalid(token);
    invalid(next);
    const list = this.tokens();
    const index = list.indexOf(token);
    if (index === -1) return false;
    const replaced = list
      .map((item) => (item === token ? next : item))
      .filter((item, position, all) => all.indexOf(item) === position);
    this.write(replaced);
    return true;
  }

  supports(): boolean {
    throw new TypeError(
      `DOMTokenList has no supported tokens for the '${this.attribute}' attribute.`,
    );
  }

  forEach(
    callback: (value: string, index: number, list: DOMTokenList) => void,
  ): void {
    for (const [index, token] of this.tokens().entries())
      callback(token, index, this);
  }

  entries(): IterableIterator<[number, string]> {
    return this.tokens().entries();
  }

  keys(): IterableIterator<number> {
    return this.tokens().keys();
  }

  values(): IterableIterator<string> {
    return this.tokens().values();
  }

  toString(): string {
    return this.value;
  }

  [Symbol.iterator](): IterableIterator<string> {
    return this.values();
  }
}
