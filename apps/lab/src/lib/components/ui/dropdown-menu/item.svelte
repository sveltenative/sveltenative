<script lang="ts">
  import { DropdownMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    variant = "default",
    ...rest
  }: DropdownMenu.ItemProps & {
    variant?: "default" | "destructive";
  } = $props();
</script>

<DropdownMenu.Item
  bind:ref
  data-variant={variant}
  class={cn(
    "flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm data-disabled:opacity-50 data-highlighted:bg-accent",
    { "text-destructive": variant === "destructive" },
    className,
  )}
  {...rest}
/>
