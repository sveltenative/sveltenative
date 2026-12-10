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
</script>

<div
  class="slider"
  {@attach slider(() => ({
    value,
    min,
    max,
    step,
    label,
    onchange: (detail) => {
      value = detail.value;
    },
  }))}
></div>

<style>
  .slider {
    align-self: stretch;
    height: 44px;
  }
</style>
