<script lang="ts">
  import type { DialogContentProps } from "bits-ui";
  import Modal from "#modal.svelte";

  let { ref = $bindable(null), ...rest }: DialogContentProps = $props();

  const passthrough: Record<string, unknown> = $derived(rest);
</script>

<Modal kind="dialog" bind:ref {...passthrough} />
