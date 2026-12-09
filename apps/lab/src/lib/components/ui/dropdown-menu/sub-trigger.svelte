<script lang="ts">
  import { DropdownMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: DropdownMenu.SubTriggerProps = $props();
</script>

<DropdownMenu.SubTrigger
  bind:ref
  class={cn(
    "flex items-center rounded-sm px-2 py-1.5 text-sm data-highlighted:bg-accent data-[state=open]:bg-accent",
    className,
  )}
  {...rest}
/>
