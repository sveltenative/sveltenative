import type { Component } from "svelte";
import { flushSync, mount } from "svelte";
import { host } from "./host.ts";
import renderer, {
  activate,
  body,
  connect,
  elementById,
  flush,
  hostFocused,
  hostInput,
  hostScrolled,
  shouldInsertKey,
} from "./renderer.ts";

function settle(): void {
  flushSync();
  flush();
}

export function start(component: Component): void {
  const native = host();
  connect(native);
  native.dispatch = (id, type) => {
    const target = elementById(id);
    if (target == null) return false;
    const event = activate(target, type);
    settle();
    return event != null && !event.defaultPrevented;
  };
  native.input = (id, value) => {
    hostInput(id, value);
    settle();
    return elementById(id)?.value ?? value;
  };
  native.key = (id, key) => {
    const isDefault = shouldInsertKey(id, key);
    settle();
    return isDefault;
  };
  native.focused = (id) => {
    hostFocused(id);
    settle();
  };
  native.scrolled = (id, x, y) => {
    hostScrolled(id, x, y);
    settle();
  };
  mount(component, { target: body, renderer });
  settle();
}
