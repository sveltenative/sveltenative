<script lang="ts">
  import { Tooltip } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    sideOffset = 4,
    ...rest
  }: Tooltip.ContentProps = $props();
</script>

<Tooltip.Portal>
  <Tooltip.Content
    bind:ref
    {sideOffset}
    class={cn(
      "z-50 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground",
      className,
    )}
    {...rest}
  />
</Tooltip.Portal>
