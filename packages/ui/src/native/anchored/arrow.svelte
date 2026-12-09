<script lang="ts">
  import { getAnchored } from "./state.svelte.ts";

  let {
    ref = $bindable(null),
  }: { ref?: HTMLElement | null } & Record<string, unknown> = $props();

  const anchored = getAnchored();

  $effect(() => {
    anchored.hasArrow = true;
    return () => {
      anchored.hasArrow = false;
    };
  });
</script>
