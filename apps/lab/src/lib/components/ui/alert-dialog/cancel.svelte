<script lang="ts">
  import { AlertDialog } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: AlertDialog.CancelProps = $props();
</script>

<AlertDialog.Cancel
  bind:ref
  class={cn(
    "inline-flex min-h-10 items-center justify-center rounded-md py-2 text-center border border-border bg-background px-4 text-sm font-medium",
    className,
  )}
  {...rest}
/>
