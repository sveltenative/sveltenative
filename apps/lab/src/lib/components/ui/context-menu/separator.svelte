<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: ContextMenu.SeparatorProps = $props();
</script>

<ContextMenu.Separator
  bind:ref
  class={cn("-mx-1 my-1 h-px bg-border", className)}
  {...rest}
/>
