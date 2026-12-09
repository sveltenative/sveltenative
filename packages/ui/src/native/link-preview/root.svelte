<script lang="ts">
  import type { Snippet } from "svelte";
  import Root from "#anchored/root.svelte";

  let {
    open = $bindable(false),
    onOpenChange,
    disabled = false,
    children,
  }: {
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    disabled?: boolean | undefined;
    children?: Snippet | undefined;
  } & Record<string, unknown> = $props();
</script>

<Root kind="link-preview" bind:open {onOpenChange} {disabled} {children} />
