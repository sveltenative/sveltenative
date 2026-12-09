<script lang="ts">
  import { Dialog } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: Dialog.DescriptionProps = $props();
</script>

<Dialog.Description
  bind:ref
  class={cn("text-sm text-muted-foreground", className)}
  {...rest}
/>
