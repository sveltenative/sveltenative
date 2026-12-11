<script lang="ts">
  const {
    level,
    label,
    onpinged,
  }: {
    level: number;
    label?: string;
    onpinged?: (detail: { level: number }) => number;
  } = $props();

  let element: HTMLMeterElement;

  export function ping(): number {
    return onpinged?.({ level }) ?? 0;
  }

  export async function currentWidth(): Promise<number> {
    return element.getBoundingClientRect().width;
  }
</script>

<meter bind:this={element} aria-label={label} min="0" max="100" value={level}
></meter>

<style>
  meter {
    width: 100%;
  }
</style>
