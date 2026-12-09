<script lang="ts">
  import type { DrawerOverlayProps } from "vaul-svelte";
  import { getDrawer } from "./context.ts";

  let {
    ref = $bindable(null),
    children: _children,
    ...rest
  }: DrawerOverlayProps = $props();

  const drawer = getDrawer();

  function register(element: HTMLElement): () => void {
    ref = element;
    drawer.overlay = element;
    return () => {
      if (drawer.overlay === element) drawer.overlay = null;
      if (ref === element) ref = null;
    };
  }
</script>

<div hidden data-vaul-overlay="" {...rest} {@attach register}></div>
