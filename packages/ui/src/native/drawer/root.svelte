<script lang="ts">
  import type { DrawerRootProps } from "vaul-svelte";
  import { Dialog } from "bits-ui";
  import { setDrawer } from "./context.ts";

  let {
    open = $bindable(false),
    activeSnapPoint = $bindable(null),
    onOpenChange,
    onOpenChangeComplete,
    onActiveSnapPointChange,
    onClose,
    snapPoints,
    dismissible = true,
    modal = true,
    children,
  }: DrawerRootProps = $props();

  setDrawer({
    get snapPoints() {
      return snapPoints;
    },
    get activeSnapPoint() {
      return activeSnapPoint;
    },
    set activeSnapPoint(value) {
      activeSnapPoint = value;
      onActiveSnapPointChange?.(value);
    },
    get dismissible() {
      return dismissible;
    },
    get modal() {
      return modal;
    },
  });
</script>

<Dialog.Root
  bind:open
  onOpenChange={(value) => {
    onOpenChange?.(value);
    if (!value) onClose?.();
  }}
  onOpenChangeComplete={(value) => onOpenChangeComplete?.(value)}
>
  {@render children?.()}
</Dialog.Root>
