<script lang="ts">
  import { DropdownMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    checked = $bindable(false),
    class: className,
    children: label,
    ...rest
  }: DropdownMenu.CheckboxItemProps = $props();
</script>

<DropdownMenu.CheckboxItem
  bind:ref
  bind:checked
  class={cn(
    "relative flex items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm data-highlighted:bg-accent",
    className,
  )}
  {...rest}
>
  {#snippet children({ checked: isChecked })}
    <span aria-hidden="true" class="absolute left-2 w-4 text-center"
      >{isChecked ? "✓" : ""}</span
    >
    {@render label?.({ checked: isChecked, indeterminate: false })}
  {/snippet}
</DropdownMenu.CheckboxItem>
