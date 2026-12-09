<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AnchoredKind } from "./state.svelte.ts";
  import { Anchored, setAnchored } from "./state.svelte.ts";

  let {
    kind,
    open = $bindable(false),
    onOpenChange,
    disabled = false,
    children,
  }: {
    kind: AnchoredKind;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    disabled?: boolean | undefined;
    children?: Snippet | undefined;
  } = $props();

  const id = $props.id();

  setAnchored(
    new Anchored({
      kind: () => kind,
      contentId: `${id}-content`,
      read: () => open,
      write: (isOpen) => {
        open = isOpen;
        onOpenChange?.(isOpen);
      },
      isDisabled: () => disabled,
    }),
  );
</script>

{@render children?.()}
