import type { SNNode } from "#renderer";
import {
  createBareElement,
  html,
  isConnectedNode,
  isCustomName,
  reacting,
  setCustomHooks,
  setDefined,
  shadowIncluding,
  SNElement,
} from "#renderer";
import { DOMException } from "#web/events";
import { bindConstruct, constructElement } from "./html-element.ts";

type Callback = (...args: Array<unknown>) => unknown;

type Definition = {
  name: string;
  localName: string;
  constructor: object;
  observed: Set<string>;
  callbacks: Map<string, Callback>;
  isFormAssociated: boolean;
  disabled: Set<string>;
  stack: Array<SNElement | typeof CONSTRUCTED>;
};

type State = "undefined" | "failed" | "precustomized" | "custom";

const CONSTRUCTED = Symbol("already constructed");

const CALLBACKS = [
  "connectedCallback",
  "disconnectedCallback",
  "adoptedCallback",
  "attributeChangedCallback",
  "connectedMoveCallback",
];

const FORM_CALLBACKS = [
  "formAssociatedCallback",
  "formResetCallback",
  "formDisabledCallback",
  "formStateRestoreCallback",
];

const byName = new Map<string, Definition>();
const byConstructor = new Map<object, Definition>();
const states = new WeakMap<SNElement, State>();
const definitions = new WeakMap<SNElement, Definition>();
const waiting = new Map<string, Promise<unknown>>();
const resolvers = new Map<string, (value: unknown) => void>();
const stack: Array<Array<SNElement>> = [];
const reactions = new Map<SNElement, Array<() => void>>();
const defining = { isActive: false };

function report(error: unknown): void {
  const reporter: unknown = Reflect.get(globalThis, "reportError");
  if (typeof reporter === "function") {
    Reflect.apply(reporter, globalThis, [error]);
    return;
  }
  queueMicrotask(() => {
    throw error;
  });
}

function process(elements: Array<SNElement>): void {
  for (const element of elements) {
    const list = reactions.get(element) ?? [];
    for (let next = list.shift(); next != null; next = list.shift()) {
      try {
        next();
      } catch (error) {
        report(error);
      }
    }
    reactions.delete(element);
  }
}

function enqueue(element: SNElement, run: () => void): void {
  const list = reactions.get(element);
  if (list == null) reactions.set(element, [run]);
  else list.push(run);
  const current = stack.at(-1);
  if (current == null) process([element]);
  else current.push(element);
}

function call(
  element: SNElement,
  definition: Definition,
  name: string,
  args: Array<unknown>,
): void {
  const callback = definition.callbacks.get(name);
  if (callback == null) return;
  enqueue(element, () => {
    Reflect.apply(callback, element, args);
  });
}

export function definitionOf(element: SNElement): Definition | undefined {
  return states.get(element) === "custom"
    ? definitions.get(element)
    : undefined;
}

export function customCall(
  element: SNElement,
  name: string,
  args: Array<unknown>,
): void {
  const definition = definitionOf(element);
  if (definition != null) call(element, definition, name, args);
}

function lookup(element: SNElement): Definition | undefined {
  const definition = byName.get(element.customName ?? element.tag);
  if (definition?.localName !== element.tag) return;
  if (element.customName == null && definition.name !== definition.localName)
    return;
  return definition;
}

function upgrade(element: SNElement, definition: Definition): void {
  const state = states.get(element);
  if (state !== undefined && state !== "undefined") return;
  definitions.set(element, definition);
  states.set(element, "failed");
  reacting(() => {
    for (const [name, value] of element.attributes.entries())
      if (definition.observed.has(name))
        call(element, definition, "attributeChangedCallback", [
          name,
          null,
          value,
          null,
        ]);
    if (isConnectedNode(element))
      call(element, definition, "connectedCallback", []);
    definition.stack.push(element);
    try {
      if (definition.disabled.has("shadow") && element.shadow != null)
        throw new DOMException(
          "Failed to execute 'define' on 'CustomElementRegistry': the element has a shadow root, but the definition disables shadow.",
          "NotSupportedError",
        );
      states.set(element, "precustomized");
      const result: unknown = Reflect.construct(
        definition.constructor as new () => unknown,
        [],
      );
      if (result !== element)
        throw new TypeError(
          "Failed to construct 'CustomElement': The result must be the same as the element being upgraded.",
        );
    } catch (error) {
      states.set(element, "failed");
      definitions.delete(element);
      reactions.delete(element);
      throw error;
    } finally {
      definition.stack.pop();
    }
    states.set(element, "custom");
    setDefined(element, true);
  });
}

function tryUpgrade(element: SNElement): void {
  const definition = lookup(element);
  if (definition == null) return;
  enqueue(element, () => {
    upgrade(element, definition);
  });
}

function markUndefined(element: SNElement): void {
  states.set(element, "undefined");
  setDefined(element, false);
}

setCustomHooks({
  isActive: () => byName.size > 0,
  isDefined: (element) => lookup(element) != null,
  enter() {
    stack.push([]);
  },
  leave() {
    const elements = stack.pop();
    if (elements != null) process(elements);
  },
  created(element, isSynchronous) {
    const definition = lookup(element);
    if (definition == null) {
      if (isCustomName(element.tag) || element.customName != null)
        markUndefined(element);
      return;
    }
    markUndefined(element);
    if (!isSynchronous) {
      enqueue(element, () => {
        upgrade(element, definition);
      });
      return;
    }
    try {
      upgrade(element, definition);
    } catch (error) {
      report(error);
    }
  },
  connected(element) {
    const state = states.get(element);
    if (state === "custom") {
      const definition = definitions.get(element);
      if (definition != null)
        call(element, definition, "connectedCallback", []);
      return;
    }
    if (state === "undefined") tryUpgrade(element);
  },
  disconnected(element) {
    const definition = definitionOf(element);
    if (definition != null)
      call(element, definition, "disconnectedCallback", []);
  },
  attributeChanged(element, name, previous, value) {
    const definition = definitionOf(element);
    if (definition?.observed.has(name) === true)
      call(element, definition, "attributeChangedCallback", [
        name,
        previous,
        value,
        null,
      ]);
  },
});

function constructNew(definition: Definition, prototype: object): SNElement {
  const element = createBareElement(definition.localName);
  if (definition.name !== definition.localName)
    element.customName = definition.name;
  Object.setPrototypeOf(element, prototype);
  definitions.set(element, definition);
  states.set(element, "custom");
  return element;
}

export type ElementInterface = { new (): SNElement; prototype: SNElement };

function construct(target: unknown): SNElement {
  const definition = byConstructor.get(target as object);
  if (definition == null || typeof target !== "function")
    throw new TypeError(
      "Failed to construct 'HTMLElement': Illegal constructor",
    );
  const prototype: unknown = Reflect.get(target, "prototype");
  const shape =
    typeof prototype === "object" && prototype != null
      ? prototype
      : SNElement.prototype;
  const last = definition.stack.at(-1);
  if (last == null) return constructNew(definition, shape);
  if (last === CONSTRUCTED)
    throw new TypeError(
      "Failed to construct 'CustomElement': This instance is already constructed",
    );
  Object.setPrototypeOf(last, shape);
  definition.stack[definition.stack.length - 1] = CONSTRUCTED;
  return last;
}

bindConstruct(construct);

export function elementInterface(
  isMatch: (element: SNElement) => boolean,
  existing?: unknown,
): ElementInterface {
  const type = (existing ??
    function (): object {
      return constructElement(new.target, "HTMLElement");
    }) as ElementInterface;
  const prototype: unknown = Reflect.get(type, "prototype");
  if (existing != null && typeof prototype === "object" && prototype != null)
    Object.setPrototypeOf(prototype, SNElement.prototype);
  else
    type.prototype = Object.create(SNElement.prototype, {
      constructor: { value: type, writable: true, configurable: true },
    }) as SNElement;
  Object.defineProperty(type, Symbol.hasInstance, {
    configurable: true,
    value(this: unknown, value: unknown): boolean {
      if (this !== type)
        return (
          typeof this === "function" &&
          typeof value === "object" &&
          value != null &&
          Object.prototype.isPrototypeOf.call(
            Reflect.get(this, "prototype"),
            value,
          )
        );
      return value instanceof SNElement && isMatch(value);
    },
  });
  return type;
}

function names(value: unknown): Set<string> {
  if (value == null) return new Set();
  if (
    typeof value !== "object" ||
    typeof Reflect.get(value, Symbol.iterator) !== "function"
  )
    throw new TypeError(
      "Failed to execute 'define' on 'CustomElementRegistry': The provided value cannot be converted to a sequence.",
    );
  return new Set(Array.from(value as Iterable<unknown>, String));
}

function prototypeOf(constructor: object): object {
  const prototype: unknown = Reflect.get(constructor, "prototype");
  if (typeof prototype !== "object" || prototype == null)
    throw new TypeError(
      "Failed to execute 'define' on 'CustomElementRegistry': The 'prototype' property of the constructor is not an object.",
    );
  return prototype;
}

function callbacksOf(
  prototype: object,
  keys: Array<string>,
  callbacks: Map<string, Callback>,
): void {
  for (const key of keys) {
    const value: unknown = Reflect.get(prototype, key);
    if (value == null) continue;
    if (typeof value !== "function")
      throw new TypeError(
        `Failed to execute 'define' on 'CustomElementRegistry': The '${key}' property of the prototype is not a function.`,
      );
    callbacks.set(key, value as Callback);
  }
}

function invalidName(name: string): DOMException {
  return new DOMException(
    `Failed to execute 'define' on 'CustomElementRegistry': "${name}" is not a valid custom element name`,
    "SyntaxError",
  );
}

function built(
  name: string,
  constructor: object,
  localName = name,
): Definition {
  const prototype = prototypeOf(constructor);
  const callbacks = new Map<string, Callback>();
  callbacksOf(prototype, CALLBACKS, callbacks);
  const observed = callbacks.has("attributeChangedCallback")
    ? names(Reflect.get(constructor, "observedAttributes"))
    : new Set<string>();
  const disabled = names(Reflect.get(constructor, "disabledFeatures"));
  const isFormAssociated = Reflect.get(constructor, "formAssociated") === true;
  if (isFormAssociated) callbacksOf(prototype, FORM_CALLBACKS, callbacks);
  return {
    name,
    localName,
    constructor,
    observed,
    callbacks,
    isFormAssociated,
    disabled,
    stack: [],
  };
}

export class CustomElementRegistry {
  define(
    name: string,
    constructor: unknown,
    options?: { extends?: string },
  ): void {
    if (typeof constructor !== "function")
      throw new TypeError(
        "Failed to execute 'define' on 'CustomElementRegistry': parameter 2 is not of type 'Function'.",
      );
    if (!isCustomName(name)) throw invalidName(name);
    if (byName.has(name))
      throw new DOMException(
        `Failed to execute 'define' on 'CustomElementRegistry': the name "${name}" has already been used with this registry`,
        "NotSupportedError",
      );
    if (byConstructor.has(constructor))
      throw new DOMException(
        "Failed to execute 'define' on 'CustomElementRegistry': this constructor has already been used with this registry",
        "NotSupportedError",
      );
    const extend = options?.extends;
    if (extend != null && isCustomName(extend))
      throw new DOMException(
        `Failed to execute 'define' on 'CustomElementRegistry': "${extend}" is a valid custom element name`,
        "NotSupportedError",
      );
    if (defining.isActive)
      throw new DOMException(
        "Failed to execute 'define' on 'CustomElementRegistry': A custom element definition is already being processed.",
        "NotSupportedError",
      );
    defining.isActive = true;
    let definition: Definition;
    try {
      definition = built(name, constructor, extend);
    } finally {
      defining.isActive = false;
    }
    byName.set(name, definition);
    byConstructor.set(constructor, definition);
    reacting(() => {
      for (const element of [html, ...shadowIncluding(html)])
        if (
          states.get(element) === "undefined" &&
          lookup(element) === definition
        )
          tryUpgrade(element);
    });
    resolvers.get(name)?.(constructor);
    resolvers.delete(name);
    waiting.delete(name);
  }

  get(name: string): unknown {
    return byName.get(name)?.constructor;
  }

  getName(constructor: unknown): string | null {
    return byConstructor.get(constructor as object)?.name ?? null;
  }

  async whenDefined(name: string): Promise<unknown> {
    if (!isCustomName(name)) throw invalidName(name);
    const found = byName.get(name);
    if (found != null) return found.constructor;
    const existing = waiting.get(name);
    if (existing != null) return existing;
    const promise = new Promise<unknown>((resolve) => {
      resolvers.set(name, resolve);
    });
    waiting.set(name, promise);
    return promise;
  }

  upgrade(root: SNNode): void {
    if (!(root instanceof SNElement)) return;
    reacting(() => {
      for (const element of [root, ...shadowIncluding(root)]) {
        const definition = lookup(element);
        if (definition != null) upgrade(element, definition);
      }
    });
  }
}

export const customElements = new CustomElementRegistry();

export function installCustomElements(): Record<string, unknown> {
  return { customElements, CustomElementRegistry };
}
