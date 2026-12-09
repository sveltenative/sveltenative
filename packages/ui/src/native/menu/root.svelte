<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MenuKind } from "./state.svelte.ts";
  import { Menu, setMenu } from "./state.svelte.ts";

  let {
    kind,
    open = $bindable(false),
    onOpenChange,
    children,
  }: {
    kind: MenuKind;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    children?: Snippet | undefined;
  } & Record<string, unknown> = $props();

  setMenu(
    new Menu({
      kind: () => kind,
      read: () => open,
      write: (isOpen) => {
        open = isOpen;
        onOpenChange?.(isOpen);
      },
    }),
  );
</script>

{@render children?.()}
