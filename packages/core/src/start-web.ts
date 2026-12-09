import type { Component } from "svelte";
import { mount } from "svelte";

export function start(component: Component): void {
  mount(component, { target: document.body });
}
