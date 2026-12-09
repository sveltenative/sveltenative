<script lang="ts">
  const { data } = $props();
</script>

<h1>{data.ready}</h1>
{#await data.later}
  <p class="later">Waiting</p>
{:then value}
  <p class="later">{value}</p>
{/await}
