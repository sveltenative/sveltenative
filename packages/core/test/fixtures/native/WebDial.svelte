<script lang="ts">
  const {
    value,
    label,
    onchange,
  }: {
    value: number;
    label: string;
    onchange?: (detail: { value: number }) => unknown;
  } = $props();
</script>

<input
  type="range"
  aria-label={label}
  {value}
  oninput={(event) => onchange?.({ value: event.currentTarget.valueAsNumber })}
/>
