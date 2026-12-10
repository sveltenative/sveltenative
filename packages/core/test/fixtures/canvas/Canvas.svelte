<script lang="ts">
  const { width = 100 }: { width?: number } = $props();
</script>

<canvas id="board" {width} height="50"></canvas>
