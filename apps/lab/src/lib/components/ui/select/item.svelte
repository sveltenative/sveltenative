<script lang="ts">
  import { Select } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    value,
    label,
    ...rest
  }: Select.ItemProps = $props();
</script>

<Select.Item
  bind:ref
  {value}
  label={label ?? value}
  class={cn(
    "relative flex items-center rounded-sm py-1.5 pr-2 pl-8 text-sm data-disabled:opacity-50 data-highlighted:bg-accent",
    className,
  )}
  {...rest}
>
  {#snippet children({ selected })}
    <span aria-hidden="true" class="absolute left-2 w-4 text-center"
      >{selected ? "✓" : ""}</span
    >
    {label ?? value}
  {/snippet}
</Select.Item>
