<script lang="ts">
  import { Select } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: Select.ContentProps = $props();
</script>

<Select.Portal>
  <Select.Content
    bind:ref
    sideOffset={4}
    class={cn(
      "z-50 max-h-72 min-w-[8rem] overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md",
      className,
    )}
    {...rest}
  >
    <Select.Viewport>{@render children?.()}</Select.Viewport>
  </Select.Content>
</Select.Portal>
