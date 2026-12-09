import { mount as mountWith } from "svelte";
import renderer from "#renderer";

export * from "svelte";

export const mount: typeof mountWith = (component, options) =>
  mountWith(component, { renderer, ...options });
