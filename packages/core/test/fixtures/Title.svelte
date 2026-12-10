<script lang="ts">
  let count = $state(0);
</script>

<svelte:head>
  <title>Inbox ({count})</title>
</svelte:head>

<button class="more" onclick={() => count++}>More</button>
