<script lang="ts">
  import { AlertDialog } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    ...rest
  }: AlertDialog.ActionProps = $props();
</script>

<AlertDialog.Action
  bind:ref
  class={cn(
    "inline-flex min-h-10 items-center justify-center rounded-md py-2 text-center bg-destructive px-4 text-sm font-medium text-white",
    className,
  )}
  {...rest}
/>
