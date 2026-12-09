import type { Component } from "svelte";
import { flushSync, mount } from "svelte";
import { host } from "./host.ts";
import renderer, {
  activate,
  body,
  connect,
  elementById,
  flush,
  hostFailed,
  hostFocused,
  hostInput,
  hostLoaded,
  hostScrolled,
  shouldInsertKey,
} from "./renderer.ts";
import { IntersectionObserver } from "./web/intersection.ts";

function settle(): void {
  flushSync();
  flush();
}

export function start(component: Component): void {
  const native = host();
  Object.assign(globalThis, { IntersectionObserver });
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
  native.loaded = (id, width, height) => {
    hostLoaded(id, width, height);
    settle();
  };
  native.failed = (id) => {
    hostFailed(id);
    settle();
  };
  mount(component, { target: body, renderer });
  settle();
}
