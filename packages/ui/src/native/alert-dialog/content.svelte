<script lang="ts">
  import type { AlertDialogContentProps } from "bits-ui";
  import Modal from "#modal.svelte";

  let { ref = $bindable(null), ...rest }: AlertDialogContentProps = $props();

  const passthrough: Record<string, unknown> = $derived(rest);
</script>

<Modal kind="alert" bind:ref {...passthrough} />
