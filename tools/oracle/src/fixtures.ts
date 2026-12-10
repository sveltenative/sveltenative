import type { Component } from "svelte";

const modules: Record<string, Component> = import.meta.glob<Component>(
  [
    "../fixtures/*.svelte",
    "../a11y/*.svelte",
    "../../../apps/*/src/App.svelte",
    "!../../../apps/native/src/App.svelte",
  ],
  { eager: true, import: "default" },
);

export const fixtures = new Map<string, Component>();
for (const [path, component] of Object.entries(modules)) {
  const name = path.startsWith("../fixtures/")
    ? path.slice("../fixtures/".length, -".svelte".length)
    : path.startsWith("../a11y/")
      ? `a11y:${path.slice("../a11y/".length, -".svelte".length)}`
      : `app:${path.split("/").at(-3) ?? path}`;
  fixtures.set(name, component);
}
