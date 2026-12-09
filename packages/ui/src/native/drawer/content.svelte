<script lang="ts">
  import type { DrawerContentProps } from "vaul-svelte";
  import Modal from "#modal.svelte";
  import { nodeId } from "#shared";
  import { getDrawer } from "./context.ts";

  let {
    ref = $bindable(null),
    onInteractOutside,
    onFocusOutside,
    ...rest
  }: DrawerContentProps = $props();

  const passthrough: Record<string, unknown> = $derived(rest);

  const drawer = getDrawer();

  function detent(point: number | string): Record<string, number> {
    if (typeof point === "number") return { fraction: point };
    const value = Number.parseFloat(point);
    return point.trim().endsWith("px")
      ? { height: value }
      : { fraction: value };
  }
</script>

<Modal
  kind="sheet"
  bind:ref
  native={() => {
    const points = drawer.snapPoints ?? [];
    const selected =
      drawer.activeSnapPoint == null
        ? -1
        : points.indexOf(drawer.activeSnapPoint);
    return {
      detents: points.map((point) => detent(point)),
      selected,
      dismissible: drawer.dismissible,
      modal: drawer.modal,
      overlay: drawer.modal ? nodeId(drawer.overlay) : null,
      fade: drawer.fadeFromIndex ?? 0,
      grabber: true,
    };
  }}
  isDismissible={() => drawer.dismissible}
  preventScroll={drawer.modal}
  trapFocus={drawer.modal}
  onInteractOutside={(event) => {
    onInteractOutside?.(event);
    if (!drawer.modal) event.preventDefault();
  }}
  onFocusOutside={(event) => {
    onFocusOutside?.(event);
    if (!drawer.modal) event.preventDefault();
  }}
  onNativeEvent={(type, detail) => {
    if (type !== "detent" || typeof detail.index !== "number") return null;
    drawer.activeSnapPoint = drawer.snapPoints?.[detail.index] ?? null;
    return null;
  }}
  {...passthrough}
/>
