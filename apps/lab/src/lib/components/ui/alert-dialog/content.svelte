<script lang="ts">
  import { AlertDialog } from "bits-ui";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: AlertDialog.ContentProps = $props();
</script>

<AlertDialog.Portal>
  <AlertDialog.Overlay class="fixed inset-0 z-50 bg-overlay" />
  <AlertDialog.Content
    bind:ref
    class={cn(
      "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-background p-6 shadow-lg sm:max-w-lg",
      className,
    )}
    {...rest}
  >
    {@render children?.()}
  </AlertDialog.Content>
</AlertDialog.Portal>
