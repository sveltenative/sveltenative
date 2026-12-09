<script lang="ts">
  import { enhance } from "$app/forms";
  import { page } from "$app/state";

  const { data, form } = $props();
</script>

<form method="POST" use:enhance>
  <input name="name" aria-label="Name" />
  <button class="add">Add</button>
</form>
{#if form?.missing}
  <p class="missing">A name is required</p>
{/if}
<p class="added">{page.form?.added ?? ""}</p>
<ul class="names">
  {#each data.names as name, index (index)}
    <li>{name}</li>
  {/each}
</ul>
