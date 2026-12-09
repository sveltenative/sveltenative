<script lang="ts">
  import type { Snippet } from "svelte";
  import Root from "./root.svelte";

  let {
    open = $bindable(false),
    onOpenChange,
    children,
  }: {
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    children?: Snippet | undefined;
  } & Record<string, unknown> = $props();
</script>

<Root kind="dropdown" bind:open {onOpenChange} {children} />
