<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: ContextMenu.SubContentProps = $props();
</script>

<ContextMenu.SubContent
  bind:ref
  class={cn(
    "z-50 min-w-[8rem] rounded-md border border-border bg-popover p-1 shadow-md",
    className,
  )}
  {...rest}
/>
