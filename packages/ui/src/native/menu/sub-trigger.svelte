<script lang="ts">
  import Item from "./item.svelte";

  let {
    ref = $bindable(null),
    ...rest
  }: { ref?: HTMLElement | null | undefined } & Record<string, unknown> =
    $props();
</script>

<Item kind="sub-trigger" bind:ref {...rest} />
