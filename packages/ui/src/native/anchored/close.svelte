<script lang="ts">
  import type { Snippet } from "svelte";
  import { getAnchored } from "./state.svelte.ts";

  let {
    ref = $bindable(null),
    child,
    children,
    onclick,
    ...rest
  }: {
    ref?: HTMLElement | null;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    onclick?: ((event: MouseEvent) => void) | null;
  } & Record<string, unknown> = $props();

  const anchored = getAnchored();
  const attributes: Record<string, unknown> = $derived({
    ...rest,
    type: "button",
    onclick: (event: MouseEvent) => {
      onclick?.(event);
      if (!event.defaultPrevented) anchored.open = false;
    },
  });
</script>

{#if child}
  {@render child({ props: attributes })}
{:else}
  <button bind:this={ref} {...attributes}>{@render children?.()}</button>
{/if}
