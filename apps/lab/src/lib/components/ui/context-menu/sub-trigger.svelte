<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: ContextMenu.SubTriggerProps = $props();
</script>

<ContextMenu.SubTrigger
  bind:ref
  class={cn(
    "flex items-center rounded-sm px-2 py-1.5 text-sm data-highlighted:bg-accent data-[state=open]:bg-accent",
    className,
  )}
  {...rest}
/>
