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

const COMPUTED_PROPERTIES: ReadonlyArray<string> = `
  accent-color align-content align-items align-self animation-delay
  animation-direction animation-duration animation-fill-mode
  animation-iteration-count animation-name animation-play-state
  animation-timing-function appearance aspect-ratio background-clip
  background-color background-image background-origin background-position
  background-repeat background-size block-size border-block-end-color
  border-block-end-style border-block-end-width border-block-start-color
  border-block-start-style border-block-start-width border-bottom-color
  border-bottom-left-radius border-bottom-right-radius border-bottom-style
  border-bottom-width border-end-end-radius border-end-start-radius
  border-inline-end-color border-inline-end-style border-inline-end-width
  border-inline-start-color border-inline-start-style
  border-inline-start-width border-left-color border-left-style
  border-left-width border-right-color border-right-style border-right-width
  border-start-end-radius border-start-start-radius border-top-color
  border-top-left-radius border-top-right-radius border-top-style
  border-top-width bottom box-shadow box-sizing caret-color clip-path clip-rule color
  color-scheme column-gap container-name container-type cx cy d direction display dominant-baseline
  fill fill-opacity fill-rule filter flex-basis flex-direction flex-grow
  flex-shrink flex-wrap font-family font-feature-settings font-size
  font-style font-variant-numeric font-weight grid-auto-columns
  grid-auto-flow grid-auto-rows grid-column-end grid-column-start
  grid-row-end grid-row-start grid-template-areas grid-template-columns
  grid-template-rows height inline-size inset-block-end inset-block-start
  inset-inline-end inset-inline-start isolation justify-content
  justify-items justify-self left letter-spacing line-height
  margin-block-end margin-block-start margin-bottom margin-inline-end
  margin-inline-start margin-left margin-right margin-top mask max-block-size
  max-height max-inline-size max-width min-block-size min-height
  min-inline-size min-width object-fit object-position opacity outline-color
  outline-offset outline-style outline-width overflow-wrap overflow-x
  overflow-y overscroll-behavior-x overscroll-behavior-y padding-block-end
  padding-block-start padding-bottom padding-inline-end padding-inline-start
  padding-left padding-right padding-top pointer-events position r right
  rotate row-gap rx ry scale stop-color stop-opacity stroke stroke-dasharray
  stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit
  stroke-opacity stroke-width text-align text-anchor text-decoration
  text-decoration-color text-decoration-line text-decoration-style
  text-indent text-overflow text-transform text-wrap-mode top transform
  transform-box transform-origin transition-behavior transition-delay transition-duration
  transition-property transition-timing-function translate unicode-bidi
  vector-effect vertical-align visibility white-space-collapse width
  will-change word-break word-spacing x y z-index -webkit-box-orient
  -webkit-line-clamp
`
  .trim()
  .split(/\s+/);

function kebab(name: string): string {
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

const computedStyles = new WeakSet<object>();

function readOnly(context: string, property: string | null): DOMException {
  const what =
    property == null ? "read-only" : `the '${property}' property is read-only`;
  return new DOMException(
    `${context}These styles are computed, and therefore ${what}.`,
    "NoModificationAllowedError",
  );
}

function executing(method: string): string {
  return `Failed to execute '${method}' on 'CSSStyleDeclaration': `;
}

type Source = { read: () => string; write: (text: string) => void };

type StyleState = {
  source: Source | null;
  computed: ((name: string) => string | null) | null;
  parentRule: object | null;
};

const states = new WeakMap<object, StyleState>();

export function withProperties<T extends CSSStyleDeclaration>(style: T): T {
  const proxy = new Proxy(style, {
    get(object, key, receiver) {
      if (
        typeof key !== "string" ||
        NOT_PROPERTIES.has(key) ||
        Reflect.has(object, key)
      )
        return Reflect.get(object, key, receiver) as unknown;
      if (/^\d+$/.test(key)) {
        const index = Number(key);
        return index < object.length ? object.item(index) : undefined;
      }
      return object.getPropertyValue(kebab(key));
    },
    set(object, key, value: unknown, receiver) {
      if (
        typeof key !== "string" ||
        key.startsWith("_") ||
        Reflect.has(object, key)
      )
        return Reflect.set(object, key, value, receiver);
      if (computedStyles.has(object))
        throw readOnly(
          `Failed to set a named property '${key}' on 'CSSStyleDeclaration': `,
          kebab(key),
        );
      object.setProperty(kebab(key), value == null ? "" : String(value));
      return true;
    },
  });
  states.set(proxy, stateOf(style));
  return proxy;
}

function stateOf(style: CSSStyleDeclaration): StyleState {
  const state = states.get(style);
  if (state == null) throw new TypeError("Illegal invocation");
  return state;
}

function declarationsOf(style: CSSStyleDeclaration): Array<Declaration> {
  return parseDeclarations(stateOf(style).source?.read() ?? "");
}

function write(
  style: CSSStyleDeclaration,
  declarations: Array<Declaration>,
): void {
  stateOf(style).source?.write(serialize(declarations));
}

export function setParentRule(
  style: CSSStyleDeclaration,
  rule: object | null,
): void {
  stateOf(style).parentRule = rule;
}

function attributeSource(owner: Owner | null): Source | null {
  return owner == null
    ? null
    : {
        read: () => owner.getAttribute("style") ?? "",
        write: (text) => {
          owner.setAttribute("style", text);
        },
      };
}

export class CSSStyleDeclaration {
  constructor(
    owner: Owner | Source | null,
    computed: ((name: string) => string | null) | null = null,
  ) {
    states.set(this, {
      source: owner != null && "read" in owner ? owner : attributeSource(owner),
      computed,
      parentRule: null,
    });
  }

  get parentRule(): object | null {
    return stateOf(this).parentRule;
  }

  get cssText(): string {
    return stateOf(this).computed == null
      ? serialize(declarationsOf(this))
      : "";
  }

  set cssText(text: string) {
    if (stateOf(this).computed != null)
      throw readOnly(
        "Failed to set the 'cssText' property on 'CSSStyleDeclaration': ",
        null,
      );
    write(this, parseDeclarations(text));
  }

  get length(): number {
    return stateOf(this).computed == null
      ? declarationsOf(this).length
      : COMPUTED_PROPERTIES.length;
  }

  get cssFloat(): string {
    return this.getPropertyValue("float");
  }

  set cssFloat(value: string) {
    if (stateOf(this).computed != null)
      throw readOnly(
        "Failed to set the 'cssFloat' property on 'CSSStyleDeclaration': ",
        "float",
      );
    this.setProperty("float", value);
  }

  item(index: number): string {
    if (stateOf(this).computed != null) return COMPUTED_PROPERTIES[index] ?? "";
    return declarationsOf(this)[index]?.name ?? "";
  }

  *[Symbol.iterator](): Iterator<string> {
    const { length } = this;
    for (let index = 0; index < length; index += 1) yield this.item(index);
  }

  getPropertyValue(name: string): string {
    const key = normalizeName(name);
    const { computed } = stateOf(this);
    if (computed != null) return computed(key) ?? "";
    return declarationsOf(this).find((item) => item.name === key)?.value ?? "";
  }

  getPropertyPriority(name: string): string {
    const key = normalizeName(name);
    return declarationsOf(this).find((item) => item.name === key)
      ?.isImportant === true
      ? "important"
      : "";
  }

  setProperty(name: string, value: string | null, priority = ""): void {
    if (stateOf(this).computed != null)
      throw readOnly(executing("setProperty"), name);
    const key = normalizeName(name);
    const text = value == null ? "" : value.trim();
    if (text === "") {
      this.removeProperty(key);
      return;
    }
    if (priority !== "" && priority.toLowerCase() !== "important") return;
    const declarations = declarationsOf(this);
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
    write(this, declarations);
  }

  removeProperty(name: string): string {
    if (stateOf(this).computed != null)
      throw readOnly(executing("removeProperty"), name);
    const key = normalizeName(name);
    const declarations = declarationsOf(this);
    const index = declarations.findIndex((item) => item.name === key);
    if (index === -1) return "";
    const [removed] = declarations.splice(index, 1);
    write(this, declarations);
    return removed?.value ?? "";
  }

  toString(): string {
    return "[object CSSStyleDeclaration]";
  }
}

export function inlineStyle(owner: Owner): CSSStyleDeclaration {
  return withProperties(new CSSStyleDeclaration(owner));
}

export function computedStyle(
  read: (name: string) => string | null,
): CSSStyleDeclaration {
  const style = new CSSStyleDeclaration(null, read);
  computedStyles.add(style);
  return withProperties(style);
}
