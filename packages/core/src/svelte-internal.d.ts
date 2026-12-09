declare module "svelte/internal/client" {
  export function render_effect(fn: () => void | (() => void)): unknown;
}
