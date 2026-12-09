<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: ContextMenu.GroupHeadingProps = $props();
</script>

<ContextMenu.GroupHeading
  bind:ref
  class={cn("px-2 py-1.5 text-sm font-semibold", className)}
  {...rest}
/>
