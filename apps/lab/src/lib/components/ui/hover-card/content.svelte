<script lang="ts">
  import { LinkPreview } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    sideOffset = 4,
    ...rest
  }: LinkPreview.ContentProps = $props();
</script>

<LinkPreview.Portal>
  <LinkPreview.Content
    bind:ref
    {sideOffset}
    class={cn(
      "z-50 w-64 rounded-md border border-border bg-popover p-4 shadow-md",
      className,
    )}
    {...rest}
  />
</LinkPreview.Portal>
