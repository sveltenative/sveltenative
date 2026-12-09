<script lang="ts">
  import { page } from "$app/state";

  const { data } = $props();
</script>

<h1>Item {data.id}</h1>
<p class="param">{typeof page.params.id} {page.params.id}</p>
<p class="data">{page.data.id}</p>
