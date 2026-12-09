import type { Component } from "svelte";
import { flushSync, mount } from "svelte";
import type { Backend, SNElement } from "./renderer.ts";
import renderer, {
  body,
  connect,
  dispatch,
  elementById,
  flush,
  SNEvent,
} from "./renderer.ts";

type Host = Backend & { dispatch?: (id: number, type: string) => boolean };

const FORM_CONTROLS = new Set([
  "button",
  "input",
  "select",
  "textarea",
  "option",
  "optgroup",
  "fieldset",
]);

function isDisabled(element: SNElement): boolean {
  return FORM_CONTROLS.has(element.tag) && element.attributes.has("disabled");
}

export function start(component: Component): void {
  const host = (globalThis as typeof globalThis & { __sveltenative?: Host })
    .__sveltenative;
  if (host == null)
    throw new Error("no native host: globalThis.__sveltenative is missing");
  connect(host);
  host.dispatch = (id, type) => {
    const target = elementById(id);
    if (target == null || isDisabled(target)) return false;
    const event = new SNEvent(type, { bubbles: true, cancelable: true });
    dispatch(target, event);
    flushSync();
    flush();
    return !event.defaultPrevented;
  };
  mount(component, { target: body, renderer });
  flushSync();
  flush();
}
