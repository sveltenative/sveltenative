<script lang="ts">
  import { Dialog } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: Dialog.TitleProps = $props();
</script>

<Dialog.Title
  bind:ref
  class={cn("text-lg leading-none font-semibold", className)}
  {...rest}
/>
