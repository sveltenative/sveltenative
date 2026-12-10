<script lang="ts">
  import { slider } from "./native.ts";

  let {
    value = $bindable(0),
    min = 0,
    max = 100,
    step = 1,
    label,
  }: {
    value?: number;
    min?: number;
    max?: number;
    step?: number;
    label: string;
  } = $props();

  const ref = slider.ref();

  export function reset(): void {
    ref.reset();
  }
</script>

<div
  class="slider"
  {@attach slider(
    () => ({
      value,
      min,
      max,
      step,
      label,
      onchange: (detail) => {
        value = detail.value;
      },
    }),
    ref,
  )}
></div>

<style>
  .slider {
    align-self: stretch;
  }
</style>
