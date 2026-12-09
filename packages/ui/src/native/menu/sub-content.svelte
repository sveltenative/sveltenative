<script lang="ts">
  import type { Snippet } from "svelte";
  import Part from "./part.svelte";

  let {
    ref = $bindable(null),
    ...rest
  }: {
    ref?: HTMLElement | null;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
  } & Record<string, unknown> = $props();
</script>

<Part role="sub-content" bind:ref {...rest} />
