<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import { setCheckboxGroup, setRadioGroup } from "#menu-state";
  import MenuRoot from "#menu/root.svelte";
  import type { SelectItem } from "./state.svelte.ts";
  import { Selection, setSelection } from "./state.svelte.ts";

  let {
    type,
    value = $bindable(type === "multiple" ? [] : ""),
    onValueChange,
    open = $bindable(false),
    onOpenChange,
    disabled = false,
    required = false,
    name = "",
    items,
    allowDeselect = false,
    autocomplete,
    children,
  }: {
    type: "single" | "multiple";
    value?: string | Array<string> | undefined;
    onValueChange?:
      | ((value: string) => void)
      | ((value: Array<string>) => void)
      | undefined;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    disabled?: boolean | undefined;
    required?: boolean | undefined;
    name?: string | undefined;
    items?: Array<SelectItem> | undefined;
    allowDeselect?: boolean | undefined;
    autocomplete?: HTMLInputAttributes["autocomplete"];
    children?: Snippet | undefined;
  } & Record<string, unknown> = $props();

  const selection = new Selection({
    type: () => type,
    read: () => value,
    write: (next) => {
      value = next;
      if (onValueChange != null)
        Reflect.apply(onValueChange, undefined, [next]);
    },
    items: () => items,
    disabled: () => disabled,
  });
  setSelection(selection);

  setRadioGroup({
    isChecked: (candidate) => selection.values.includes(candidate),
    choose: (candidate) => {
      const isSame = selection.values.includes(candidate);
      if (isSame && !allowDeselect) return;
      selection.set(isSame ? "" : candidate);
    },
  });
  setCheckboxGroup({
    isChecked: (candidate) => selection.values.includes(candidate),
    choose: (candidate) => {
      const values = selection.values;
      selection.set(
        values.includes(candidate)
          ? values.filter((other) => other !== candidate)
          : [...values, candidate],
      );
    },
  });
</script>

<MenuRoot kind="select" bind:open {onOpenChange} {children} />
{#if name !== ""}
  {#each type === "multiple" && selection.values.length > 0 ? selection.values : [selection.values[0] ?? ""] as entry, index (index)}
    <input
      hidden
      {name}
      value={entry}
      {autocomplete}
      disabled={disabled || undefined}
      required={required || undefined}
    />
  {/each}
{/if}
