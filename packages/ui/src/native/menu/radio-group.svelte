<script lang="ts">
  import type { Snippet } from "svelte";
  import Part from "./part.svelte";
  import { setRadioGroup } from "./state.svelte.ts";

  let {
    value = $bindable(""),
    onValueChange,
    ref = $bindable(null),
    ...rest
  }: {
    value?: string;
    onValueChange?: (value: string) => void;
    ref?: HTMLElement | null;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
  } & Record<string, unknown> = $props();

  setRadioGroup({
    isChecked: (candidate) => candidate === value,
    choose: (candidate) => {
      if (candidate === value) return;
      value = candidate;
      onValueChange?.(candidate);
    },
  });
</script>

<Part role="group" bind:ref {...rest} />
