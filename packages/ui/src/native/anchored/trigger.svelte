<script lang="ts">
  import type { Snippet } from "svelte";
  import { createAttachmentKey } from "svelte/attachments";
  import { getAnchored } from "./state.svelte.ts";

  const LONG_PRESS = 500;

  let {
    ref = $bindable(null),
    child,
    children,
    disabled = false,
    onclick,
    onpointerdown,
    onpointerup,
    onpointercancel,
    oncontextmenu,
    ...rest
  }: {
    ref?: HTMLElement | null;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    disabled?: boolean | null;
    onclick?: ((event: MouseEvent) => void) | null;
    onpointerdown?: ((event: PointerEvent) => void) | null;
    onpointerup?: ((event: PointerEvent) => void) | null;
    onpointercancel?: ((event: PointerEvent) => void) | null;
    oncontextmenu?: ((event: MouseEvent) => void) | null;
  } & Record<string, unknown> = $props();

  const anchored = getAnchored();
  const register = createAttachmentKey();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let didLongPress = false;

  function cancel(): void {
    if (timer != null) clearTimeout(timer);
    timer = null;
  }

  function attach(node: HTMLElement): () => void {
    anchored.trigger = node;
    ref = node;
    return () => {
      if (anchored.trigger === node) anchored.trigger = null;
      ref = null;
    };
  }

  const attributes: Record<string, unknown> = $derived({
    ...rest,
    "data-state": anchored.open
      ? anchored.kind === "tooltip"
        ? "delayed-open"
        : "open"
      : "closed",
    [`data-${anchored.kind}-trigger`]: "",
    ...(anchored.kind === "popover" && {
      type: "button",
      disabled,
      "aria-haspopup": "dialog",
      "aria-expanded": anchored.open,
      "aria-controls": anchored.contentId,
    }),
    ...(anchored.kind === "link-preview" && {
      role: "button",
      "aria-haspopup": "dialog",
      "aria-expanded": anchored.open,
      "aria-controls": anchored.contentId,
    }),
    ...(anchored.kind === "tooltip" && {
      type: "button",
      disabled,
      "aria-describedby": anchored.open ? anchored.contentId : undefined,
    }),
    [register]: attach,
    onclick: (event: MouseEvent) => {
      onclick?.(event);
      if (didLongPress) {
        didLongPress = false;
        event.preventDefault();
        return;
      }
      if (anchored.kind === "popover" && !event.defaultPrevented)
        anchored.open = !anchored.open;
    },
    onpointerdown: (event: PointerEvent) => {
      onpointerdown?.(event);
      didLongPress = false;
      if (anchored.kind === "popover" || disabled === true) return;
      cancel();
      timer = setTimeout(() => {
        timer = null;
        didLongPress = true;
        anchored.open = true;
      }, LONG_PRESS);
    },
    onpointerup: (event: PointerEvent) => {
      onpointerup?.(event);
      cancel();
    },
    onpointercancel: (event: PointerEvent) => {
      onpointercancel?.(event);
      cancel();
    },
    ...((anchored.kind !== "popover" || oncontextmenu != null) && {
      oncontextmenu: (event: MouseEvent) => {
        oncontextmenu?.(event);
        if (anchored.kind === "popover" || event.defaultPrevented) return;
        event.preventDefault();
        if (disabled !== true) anchored.open = true;
      },
    }),
  });
</script>

{#if child}
  {@render child({ props: attributes })}
{:else if anchored.kind === "link-preview"}
  <a {...attributes}>{@render children?.()}</a>
{:else}
  <button {...attributes}>{@render children?.()}</button>
{/if}
