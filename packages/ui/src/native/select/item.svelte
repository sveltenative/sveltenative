<script lang="ts">
  import type { Snippet } from "svelte";
  import MenuItem from "#menu/item.svelte";
  import { getSelection } from "./state.svelte.ts";

  let {
    value,
    label,
    disabled = false,
    ref = $bindable(null),
    child: render,
    children,
    onHighlight: _onHighlight,
    onUnhighlight: _onUnhighlight,
    ...rest
  }: {
    value: string;
    label?: string | undefined;
    disabled?: boolean | undefined;
    ref?: HTMLElement | null | undefined;
    child?:
      | Snippet<
          [
            {
              props: Record<string, unknown>;
              selected: boolean;
              highlighted: boolean;
            },
          ]
        >
      | undefined;
    children?:
      | Snippet<[{ selected: boolean; highlighted: boolean }]>
      | undefined;
    onHighlight?: (() => void) | undefined;
    onUnhighlight?: (() => void) | undefined;
  } & Record<string, unknown> = $props();

  const selection = getSelection();

  $effect(() => selection.register(value, label ?? value));
</script>

<MenuItem
  kind={selection.type === "multiple" ? "checkbox" : "radio"}
  {value}
  textValue={label}
  {disabled}
  closeOnSelect={selection.type !== "multiple"}
  {...rest}
>
  {#snippet child({ props, checked })}
    {const attributes: Record<string, unknown> = $derived({
      ...props,
      role: "option",
      "aria-checked": undefined,
      "aria-selected": checked,
      "data-value": value,
      "data-label": label,
      "data-selected": checked ? "" : undefined,
      "data-select-item": "",
    })}
    {#if render}
      {@render render({
        props: attributes,
        selected: checked,
        highlighted: false,
      })}
    {:else}
      <div bind:this={ref} {...attributes}>
        {@render children?.({ selected: checked, highlighted: false })}
      </div>
    {/if}
  {/snippet}
</MenuItem>
