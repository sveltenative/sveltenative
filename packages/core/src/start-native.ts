import type { Component } from "svelte";
import { mount } from "svelte";
import { settle } from "./dom/index.ts";
import renderer, { body } from "./renderer.ts";

export function start(component: Component): void {
  mount(component, { target: body, renderer });
  settle();
}
