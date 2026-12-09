<script lang="ts">
  import { Select } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: Select.TriggerProps = $props();
</script>

<Select.Trigger
  bind:ref
  class={cn(
    "flex min-h-10 w-full items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-sm data-placeholder:text-muted-foreground",
    className,
  )}
  {...rest}
>
  {@render children?.()}
  <span aria-hidden="true" class="text-muted-foreground">⌄</span>
</Select.Trigger>
