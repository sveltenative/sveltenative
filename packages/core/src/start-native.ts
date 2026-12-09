import type { Component } from "svelte";
import { flushSync, mount } from "svelte";
import type { Backend } from "./renderer.ts";
import renderer, {
  activate,
  body,
  connect,
  elementById,
  flush,
} from "./renderer.ts";

type Host = Backend & { dispatch?: (id: number, type: string) => boolean };

export function start(component: Component): void {
  const host = (globalThis as typeof globalThis & { __sveltenative?: Host })
    .__sveltenative;
  if (host == null)
    throw new Error("no native host: globalThis.__sveltenative is missing");
  connect(host);
  host.dispatch = (id, type) => {
    const target = elementById(id);
    if (target == null) return false;
    const event = activate(target, type);
    flushSync();
    flush();
    return event != null && !event.defaultPrevented;
  };
  mount(component, { target: body, renderer });
  flushSync();
  flush();
}
