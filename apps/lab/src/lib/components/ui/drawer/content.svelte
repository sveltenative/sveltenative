<script lang="ts">
  import { Drawer } from "vaul-svelte";
  import { cn } from "#utils";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: Drawer.ContentProps = $props();
</script>

<Drawer.Portal>
  <Drawer.Overlay class="fixed inset-0 z-50 bg-overlay" />
  <Drawer.Content
    bind:ref
    class={cn(
      "fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-[10px] border border-border bg-background p-6",
      className,
    )}
    {...rest}
  >
    <Drawer.Handle class="mx-auto h-1.5 w-12 rounded-full bg-muted" />
    {@render children?.()}
  </Drawer.Content>
</Drawer.Portal>
