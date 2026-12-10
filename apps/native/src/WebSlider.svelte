<script lang="ts">
  const {
    value,
    min,
    max,
    step,
    label,
    onchange,
  }: {
    value: number;
    min: number;
    max: number;
    step: number;
    label: string;
    onchange?: (detail: { value: number }) => unknown;
  } = $props();

  export function reset(): void {
    onchange?.({ value: min });
  }
</script>

<input
  type="range"
  aria-label={label}
  {min}
  {max}
  {step}
  {value}
  oninput={(event) => onchange?.({ value: event.currentTarget.valueAsNumber })}
/>

<style>
  input {
    width: 100%;
    margin: 0;
  }
</style>
