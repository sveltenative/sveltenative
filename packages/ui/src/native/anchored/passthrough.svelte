<script lang="ts">
  import type { Snippet } from "svelte";

  const { children }: { children?: Snippet } & Record<string, unknown> =
    $props();
</script>

{@render children?.()}
