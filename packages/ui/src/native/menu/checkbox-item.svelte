<script lang="ts">
  import Item from "./item.svelte";

  let {
    ref = $bindable(null),
    checked = $bindable(false),
    indeterminate = $bindable(false),
    ...rest
  }: {
    ref?: HTMLElement | null | undefined;
    checked?: boolean | undefined;
    indeterminate?: boolean | undefined;
  } & Record<string, unknown> = $props();
</script>

<Item kind="checkbox" bind:ref bind:checked bind:indeterminate {...rest} />
