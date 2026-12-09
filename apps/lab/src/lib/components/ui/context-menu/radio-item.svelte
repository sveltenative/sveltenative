<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children: label,
    ...rest
  }: ContextMenu.RadioItemProps = $props();
</script>

<ContextMenu.RadioItem
  bind:ref
  class={cn(
    "relative flex items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm data-highlighted:bg-accent",
    className,
  )}
  {...rest}
>
  {#snippet children({ checked })}
    <span aria-hidden="true" class="absolute left-2 w-4 text-center"
      >{checked ? "•" : ""}</span
    >
    {@render label?.({ checked })}
  {/snippet}
</ContextMenu.RadioItem>
