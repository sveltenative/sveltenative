<script lang="ts">
  import { Combobox } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    value,
    label,
    ...rest
  }: Combobox.ItemProps = $props();
</script>

<Combobox.Item
  bind:ref
  {value}
  label={label ?? value}
  class={cn(
    "flex min-h-10 items-center rounded-sm px-2 text-sm data-highlighted:bg-accent",
    className,
  )}
  {...rest}
>
  {label ?? value}
</Combobox.Item>
