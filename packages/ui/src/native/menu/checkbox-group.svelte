<script lang="ts">
  import type { Snippet } from "svelte";
  import Part from "./part.svelte";
  import { setCheckboxGroup } from "./state.svelte.ts";

  let {
    value = $bindable([]),
    onValueChange,
    ref = $bindable(null),
    ...rest
  }: {
    value?: Array<string>;
    onValueChange?: (value: Array<string>) => void;
    ref?: HTMLElement | null;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
  } & Record<string, unknown> = $props();

  setCheckboxGroup({
    isChecked: (candidate) => value.includes(candidate),
    choose: (candidate) => {
      value = value.includes(candidate)
        ? value.filter((other) => other !== candidate)
        : [...value, candidate];
      onValueChange?.(value);
    },
  });
</script>

<Part role="group" bind:ref {...rest} />
