<script lang="ts">
  import type { Snippet } from "svelte";
  import { getSelection } from "./state.svelte.ts";

  type Selected = { value: string; label: string };
  type SnippetProps = {
    selection:
      | {
          type: "single";
          selected?: Selected | undefined;
          setValue: (value: string) => void;
        }
      | {
          type: "multiple";
          selected: Array<Selected>;
          setValue: (value: Array<string>) => void;
        };
    placeholder: string | null;
    disabled: boolean;
  };

  let {
    ref = $bindable(null),
    placeholder,
    child,
    children,
    ...rest
  }: {
    ref?: HTMLElement | null | undefined;
    placeholder?: string | undefined;
    child?:
      | Snippet<[{ props: Record<string, unknown> } & SnippetProps]>
      | undefined;
    children?: Snippet<[SnippetProps]> | undefined;
  } & Record<string, unknown> = $props();

  const id = $props.id();
  const selection = getSelection();

  const selected: Array<Selected> = $derived(
    selection.values.map((value) => ({ value, label: selection.label(value) })),
  );
  const snippetProps: SnippetProps = $derived({
    selection:
      selection.type === "single"
        ? {
            type: "single",
            selected: selected[0],
            setValue: (value: string) => selection.set(value),
          }
        : {
            type: "multiple",
            selected,
            setValue: (value: Array<string>) => selection.set(value),
          },
    placeholder: placeholder ?? null,
    disabled: selection.disabled,
  });
  const attributes: Record<string, unknown> = $derived({
    ...rest,
    id,
    "data-placeholder": selection.hasValue ? undefined : "",
    "data-select-value": "",
  });
  const text = $derived(
    selected.length > 0
      ? selected.map((entry) => entry.label).join(", ")
      : placeholder,
  );
</script>

{#if child}
  {@render child({ props: attributes, ...snippetProps })}
{:else}
  <span bind:this={ref} {...attributes}>
    {#if children}
      {@render children(snippetProps)}
    {:else}
      {text}
    {/if}
  </span>
{/if}
