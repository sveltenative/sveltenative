<script lang="ts">
  const { data } = $props();
</script>

<h1>Items</h1>
<ul>
  {#each data.items as item (item)}
    <li>{item}</li>
  {/each}
</ul>
