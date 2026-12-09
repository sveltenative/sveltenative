<script lang="ts">
  import { Popover } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    sideOffset = 4,
    ...rest
  }: Popover.ContentProps = $props();
</script>

<Popover.Portal>
  <Popover.Content
    bind:ref
    {sideOffset}
    class={cn(
      "z-50 w-72 rounded-md border border-border bg-popover p-4 shadow-md",
      className,
    )}
    {...rest}
  />
</Popover.Portal>
