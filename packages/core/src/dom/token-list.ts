import { DOMException } from "#web/events";

type Owner = {
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
};

function context(method: string): string {
  return `Failed to execute '${method}' on 'DOMTokenList': `;
}

function invalid(token: string, method: string): void {
  if (token === "")
    throw new DOMException(
      `${context(method)}The token provided must not be empty.`,
      "SyntaxError",
    );
  if (/\s/.test(token))
    throw new DOMException(
      `${context(method)}The token provided ('${token}') contains HTML space characters, which are not valid in tokens.`,
      "InvalidCharacterError",
    );
}

export const LINK_RELATIONS: ReadonlySet<string> = new Set([
  "alternate",
  "apple-touch-icon",
  "apple-touch-icon-precomposed",
  "canonical",
  "compression-dictionary",
  "dns-prefetch",
  "icon",
  "manifest",
  "modulepreload",
  "next",
  "preconnect",
  "prefetch",
  "preload",
  "prerender",
  "stylesheet",
]);

export const HYPERLINK_RELATIONS: ReadonlySet<string> = new Set([
  "noopener",
  "noreferrer",
  "opener",
]);

export const SANDBOX_FLAGS: ReadonlySet<string> = new Set([
  "allow-downloads",
  "allow-forms",
  "allow-modals",
  "allow-orientation-lock",
  "allow-pointer-lock",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-presentation",
  "allow-same-origin",
  "allow-scripts",
  "allow-storage-access-by-user-activation",
  "allow-top-navigation",
  "allow-top-navigation-by-user-activation",
]);

export class DOMTokenList {
  private readonly owner: Owner;
  private readonly attribute: string;
  private readonly supported: ReadonlySet<string> | null;

  constructor(
    owner: Owner,
    attribute: string,
    supported: ReadonlySet<string> | null = null,
  ) {
    this.owner = owner;
    this.attribute = attribute;
    this.supported = supported;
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
    for (const token of tokens) invalid(token, "add");
    const list = this.tokens();
    for (const token of tokens) if (!list.includes(token)) list.push(token);
    this.write(list);
  }

  remove(...tokens: Array<string>): void {
    for (const token of tokens) invalid(token, "remove");
    if (this.owner.getAttribute(this.attribute) == null) return;
    this.write(this.tokens().filter((token) => !tokens.includes(token)));
  }

  toggle(token: string, isForced?: boolean): boolean {
    invalid(token, "toggle");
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
    invalid(token, "replace");
    invalid(next, "replace");
    const list = this.tokens();
    const index = list.indexOf(token);
    if (index === -1) return false;
    const replaced = list
      .map((item) => (item === token ? next : item))
      .filter((item, position, all) => all.indexOf(item) === position);
    this.write(replaced);
    return true;
  }

  supports(token: string): boolean {
    if (this.supported == null)
      throw new TypeError(
        `${context("supports")}DOMTokenList has no supported tokens.`,
      );
    return this.supported.has(token.toLowerCase());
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
