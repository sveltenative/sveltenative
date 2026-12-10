import type { SNElement } from "#renderer";
import type { DOMRectList } from "#web/geometry";
import { DOMException } from "#web/events";
import { DOMRect, rectList } from "#web/geometry";
import { method } from "./node-members.ts";

const TOKEN = Symbol("OpaqueRange");
const VALUE_TYPES = new Set(["text", "search", "url", "tel", "password"]);

type RangeState = {
  control: SNElement | null;
  start: number;
  end: number;
  value: string;
};

const states = new WeakMap<object, RangeState>();

function valueOf(control: SNElement): string {
  return Reflect.get(control, "value");
}

function shift(
  offset: number,
  at: number,
  removed: number,
  added: number,
): number {
  if (offset <= at) return offset;
  if (offset <= at + removed) return at;
  return offset + added - removed;
}

function stateOf(range: object): RangeState {
  const state = states.get(range);
  if (state == null) throw new TypeError("Illegal invocation");
  const { control } = state;
  if (control == null) return state;
  const next = valueOf(control);
  const previous = state.value;
  if (next === previous) return state;
  let prefix = 0;
  while (
    prefix < next.length &&
    prefix < previous.length &&
    next[prefix] === previous[prefix]
  )
    prefix++;
  let suffix = 0;
  while (
    suffix < next.length - prefix &&
    suffix < previous.length - prefix &&
    next.at(-1 - suffix) === previous.at(-1 - suffix)
  )
    suffix++;
  const removed = previous.length - prefix - suffix;
  const added = next.length - prefix - suffix;
  state.start = shift(state.start, prefix, removed, added);
  state.end = shift(state.end, prefix, removed, added);
  state.value = next;
  return state;
}

export class AbstractRange {
  constructor(token?: symbol) {
    if (token !== TOKEN) throw new TypeError("Illegal constructor");
  }

  get collapsed(): boolean {
    const { start, end } = stateOf(this);
    return start === end;
  }

  get startOffset(): number {
    return stateOf(this).start;
  }

  get endOffset(): number {
    return stateOf(this).end;
  }
}

export class OpaqueRange extends AbstractRange {
  disconnect(): void {
    const state = stateOf(this);
    state.control = null;
    state.start = 0;
    state.end = 0;
  }

  getClientRects(): DOMRectList {
    const { control, start, end } = stateOf(this);
    return rectList(
      control == null || start === end || !control.isConnected
        ? []
        : [control.getBoundingClientRect()],
    );
  }

  getBoundingClientRect(): DOMRect {
    const { control, start, end } = stateOf(this);
    return control == null || start === end
      ? new DOMRect()
      : control.getBoundingClientRect();
  }
}

export function createValueRange(
  control: SNElement,
  args: Array<unknown>,
  owner: string,
): OpaqueRange {
  const context = `Failed to execute 'createValueRange' on '${owner}': `;
  if (
    owner === "HTMLInputElement" &&
    !VALUE_TYPES.has(Reflect.get(control, "type"))
  )
    throw new DOMException(
      `${context}<input> element must be of a text field type: text, search, url, tel, or password.`,
      "NotSupportedError",
    );
  const value = valueOf(control);
  const start = Math.trunc(Number(args[0])) >>> 0;
  const end = Math.trunc(Number(args[1])) >>> 0;
  if (start > value.length || end > value.length)
    throw new DOMException(
      `${context}Start or end offset exceeds value length.`,
      "IndexSizeError",
    );
  const range = new OpaqueRange(TOKEN);
  states.set(range, { control, start, end: Math.max(start, end), value });
  return range;
}

export function installOpaqueRanges(prototypes: {
  input: object;
  textarea: object;
}): void {
  for (const type of [AbstractRange, OpaqueRange])
    Object.defineProperty(type.prototype, Symbol.toStringTag, {
      configurable: true,
      value: type.name,
    });
  Object.defineProperty(prototypes.input, "createValueRange", {
    ...method(
      "HTMLInputElement",
      "createValueRange",
      2,
      (self: SNElement, args) =>
        createValueRange(self, args, "HTMLInputElement"),
    ),
  });
  Object.defineProperty(prototypes.textarea, "createValueRange", {
    ...method(
      "HTMLTextAreaElement",
      "createValueRange",
      2,
      (self: SNElement, args) =>
        createValueRange(self, args, "HTMLTextAreaElement"),
    ),
  });
}

export const rangeGlobals = { AbstractRange, OpaqueRange };
