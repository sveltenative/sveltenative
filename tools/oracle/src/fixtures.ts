import type { Component } from "svelte";

const modules = import.meta.glob<Component>(
  [
    "../fixtures/*.svelte",
    "../a11y/*.svelte",
    "../../../apps/*/src/App.svelte",
    "!../../../apps/native/src/App.svelte",
  ],
  { import: "default" },
);

const loaders = new Map<string, () => Promise<Component>>();
for (const [path, load] of Object.entries(modules)) {
  const name = path.startsWith("../fixtures/")
    ? path.slice("../fixtures/".length, -".svelte".length)
    : path.startsWith("../a11y/")
      ? `a11y:${path.slice("../a11y/".length, -".svelte".length)}`
      : `app:${path.split("/").at(-3) ?? path}`;
  loaders.set(name, load);
}

export const fixtureNames: ReadonlyArray<string> = [...loaders.keys()];

export async function loadFixture(name: string): Promise<Component> {
  const load = loaders.get(name);
  if (load == null) throw new Error(`unknown fixture ${name}`);
  return load();
}
