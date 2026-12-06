<script lang="ts">
  const { source, tag }: { source: string; tag: string } = $props();
</script>

<svelte:element
  this={tag}
  loweredfrom={source}
  data-loc="src/Lowered.svelte:6:1"
  font="headline"
  size={20}
></svelte:element>
