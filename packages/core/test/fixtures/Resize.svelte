<script lang="ts">
  let width = $state(0);
  let events = $state(0);
</script>

<svelte:window bind:innerWidth={width} onresize={() => events++} />
<p>{width} {events}</p>
