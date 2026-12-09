<script lang="ts">
  import MenuTrigger from "#menu/trigger.svelte";
  import { getSelection } from "./state.svelte.ts";

  let {
    ref = $bindable(null),
    disabled = false,
    ...rest
  }: { ref?: HTMLElement | null; disabled?: boolean | null } & Record<
    string,
    unknown
  > = $props();

  const selection = getSelection();
</script>

<MenuTrigger
  bind:ref
  disabled={disabled === true || selection.disabled}
  data-placeholder={selection.hasValue ? undefined : ""}
  {...rest}
/>
