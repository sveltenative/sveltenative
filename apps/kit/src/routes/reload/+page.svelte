<script lang="ts">
  import { goto, invalidate, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";

  const { data } = $props();
</script>

<p class="loads">{data.loads}</p>
<p class="count">{data.count}</p>
<button class="url" onclick={() => invalidate(resolve("/api/count"))}>
  Refetch the count
</button>
<button class="dependency" onclick={() => invalidate("app:loads")}>
  Rerun the server load
</button>
<button class="all" onclick={() => invalidateAll()}>Rerun every load</button>
<button class="goto" onclick={() => goto(resolve("/about"))}>Go to About</button
>
