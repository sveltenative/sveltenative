import type { Component } from "svelte";
import { flushSync, mount } from "svelte";
import { host } from "./host.ts";
import renderer, {
  activate,
  body,
  connect,
  elementById,
  flush,
} from "./renderer.ts";

export function start(component: Component): void {
  const native = host();
  connect(native);
  native.dispatch = (id, type) => {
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
