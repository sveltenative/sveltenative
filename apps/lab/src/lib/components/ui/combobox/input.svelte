<script lang="ts">
  import { Combobox } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: Combobox.InputProps = $props();
</script>

<Combobox.Input
  bind:ref
  class={cn(
    "h-10 w-full rounded-md border border-border bg-background px-3 text-sm",
    className,
  )}
  {...rest}
/>
