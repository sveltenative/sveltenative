import { DOMException } from "#web/events";

type Declaration = { name: string; value: string; isImportant: boolean };
type Owner = {
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
};

const NOT_PROPERTIES = new Set([
  "cssText",
  "length",
  "parentRule",
  "cssFloat",
  "getPropertyValue",
  "getPropertyPriority",
  "setProperty",
  "removeProperty",
  "item",
  "toString",
  "constructor",
]);

export function kebab(name: string): string {
  if (name === "cssFloat") return "float";
  if (name.startsWith("--")) return name;
  const dashed = name.replaceAll(
    /[A-Z]/g,
    (letter) => `-${letter.toLowerCase()}`,
  );
  return /^(?:webkit|moz|ms)-/.test(dashed) ? `-${dashed}` : dashed;
}

function normalizeName(name: string): string {
  return name.startsWith("--") ? name : name.toLowerCase();
}

function split(text: string, separator: string): Array<string> {
  const parts: Array<string> = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const character of text) {
    if (quote !== "") {
      if (character === quote) quote = "";
      current += character;
      continue;
    }
    switch (character) {
      case '"':
      case "'": {
        quote = character;
        break;
      }
      case "(": {
        depth += 1;
        break;
      }
      case ")": {
        depth = Math.max(0, depth - 1);
        break;
      }
      default: {
        if (character === separator && depth === 0) {
          parts.push(current);
          current = "";
          continue;
        }
      }
    }
    current += character;
  }
  parts.push(current);
  return parts;
}

export function parseDeclarations(text: string): Array<Declaration> {
  const declarations: Array<Declaration> = [];
  for (const part of split(text, ";")) {
    const colon = part.indexOf(":");
    if (colon === -1) continue;
    const name = normalizeName(part.slice(0, colon).trim());
    let value = part.slice(colon + 1).trim();
    const important = /\s*!\s*important\s*$/i.exec(value);
    const isImportant = important != null;
    if (important != null) value = value.slice(0, important.index).trim();
    if (name === "" || value === "") continue;
    const existing = declarations.findIndex((item) => item.name === name);
    if (existing !== -1) declarations.splice(existing, 1);
    declarations.push({ name, value, isImportant });
  }
  return declarations;
}

function serialize(declarations: Array<Declaration>): string {
  return declarations
    .map(
      ({ name, value, isImportant }) =>
        `${name}: ${value}${isImportant ? " !important" : ""};`,
    )
    .join(" ");
}

function withProperties<T extends object>(
  target: T,
  read: (name: string) => string,
  write: ((name: string, value: string) => void) | null,
): T {
  return new Proxy(target, {
    get(object, key, receiver) {
      if (
        typeof key !== "string" ||
        NOT_PROPERTIES.has(key) ||
        Reflect.has(object, key)
      )
        return Reflect.get(object, key, receiver) as unknown;
      if (/^\d+$/.test(key))
        return (object as { item: (index: number) => string }).item(
          Number(key),
        );
      return read(kebab(key));
    },
    set(object, key, value: unknown, receiver) {
      if (write == null || typeof key !== "string" || Reflect.has(object, key))
        return Reflect.set(object, key, value, receiver);
      write(kebab(key), value == null ? "" : String(value));
      return true;
    },
  });
}

export class CSSStyleDeclaration {
  private readonly owner: Owner | null;
  private readonly computed: ((name: string) => string | null) | null;

  constructor(
    owner: Owner | null,
    computed: ((name: string) => string | null) | null = null,
  ) {
    this.owner = owner;
    this.computed = computed;
  }

  private declarations(): Array<Declaration> {
    return parseDeclarations(this.owner?.getAttribute("style") ?? "");
  }

  private write(declarations: Array<Declaration>): void {
    if (this.computed != null)
      throw new DOMException(
        "Failed to set a property on 'CSSStyleDeclaration': These styles are computed, and therefore read-only.",
        "NoModificationAllowedError",
      );
    this.owner?.setAttribute("style", serialize(declarations));
  }

  get cssText(): string {
    return this.computed == null ? serialize(this.declarations()) : "";
  }

  set cssText(text: string) {
    this.write(parseDeclarations(text));
  }

  get length(): number {
    return this.computed == null ? this.declarations().length : 0;
  }

  get parentRule(): null {
    return null;
  }

  get cssFloat(): string {
    return this.getPropertyValue("float");
  }

  set cssFloat(value: string) {
    this.setProperty("float", value);
  }

  item(index: number): string {
    return this.declarations()[index]?.name ?? "";
  }

  getPropertyValue(name: string): string {
    const key = normalizeName(name);
    if (this.computed != null) return this.computed(key) ?? "";
    return this.declarations().find((item) => item.name === key)?.value ?? "";
  }

  getPropertyPriority(name: string): string {
    const key = normalizeName(name);
    return this.declarations().find((item) => item.name === key)
      ?.isImportant === true
      ? "important"
      : "";
  }

  setProperty(name: string, value: string | null, priority = ""): void {
    const key = normalizeName(name);
    const text = value == null ? "" : value.trim();
    if (text === "") {
      this.removeProperty(key);
      return;
    }
    if (priority !== "" && priority.toLowerCase() !== "important") return;
    const declarations = this.declarations();
    const existing = declarations.find((item) => item.name === key);
    if (existing == null)
      declarations.push({
        name: key,
        value: text,
        isImportant: priority !== "",
      });
    else {
      existing.value = text;
      existing.isImportant = priority !== "";
    }
    this.write(declarations);
  }

  removeProperty(name: string): string {
    const key = normalizeName(name);
    const declarations = this.declarations();
    const index = declarations.findIndex((item) => item.name === key);
    if (index === -1) return "";
    const [removed] = declarations.splice(index, 1);
    this.write(declarations);
    return removed?.value ?? "";
  }

  toString(): string {
    return "[object CSSStyleDeclaration]";
  }
}

export function inlineStyle(owner: Owner): CSSStyleDeclaration {
  const style = new CSSStyleDeclaration(owner);
  return withProperties(
    style,
    (name) => style.getPropertyValue(name),
    (name, value) => {
      style.setProperty(name, value);
    },
  );
}

export function computedStyle(
  read: (name: string) => string | null,
): CSSStyleDeclaration {
  const style = new CSSStyleDeclaration(null, read);
  return withProperties(style, (name) => read(name) ?? "", null);
}
