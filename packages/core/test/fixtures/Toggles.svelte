<script lang="ts">
  let isMixed = $state(true);
  let isOpen = $state(false);
</script>

<input class="mixed" type="checkbox" bind:indeterminate={isMixed} />
<details class="details" bind:open={isOpen}>
  <summary class="summary">More</summary>Body
</details>
<button class="reset" onclick={() => (isMixed = true)}>Mix</button>
<p class="state">{isMixed}|{isOpen}</p>
