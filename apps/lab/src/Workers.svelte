<script lang="ts">
  import Button from "#lib/components/ui/button.svelte";
  import type { Item, Order, Result } from "./lib/items.ts";
  import ItemsWorker from "./lib/items-worker.ts?worker";
  import { COUNT, generate, search } from "./lib/items.ts";

  let text = $state("");
  let order = $state<Order>("score");
  let isMain = $state(false);
  let result = $state<Result | null>(null);
  let pending = $state(0);
  let local: Array<Item> | null = null;
  const worker = new ItemsWorker({ name: "items" });

  worker.addEventListener("message", (event: MessageEvent<Result>) => {
    if (event.data.id === pending) result = event.data;
  });

  $effect(() => () => {
    worker.terminate();
  });

  function run(): void {
    pending += 1;
    const query = { id: pending, text, order };
    if (!isMain) {
      worker.postMessage(query);
      return;
    }
    local ??= generate(COUNT);
    result = search(local, query);
  }

  run();
</script>

<section
  class="workers flex flex-col gap-3 rounded-lg border border-border p-4"
>
  <h2 class="font-medium">Worker</h2>
  <p class="text-sm text-muted-foreground">
    Search 100,000 items in a Web Worker while the page keeps scrolling.
  </p>
  <input
    class="worker-search h-10 rounded-md border border-border bg-background px-3 text-base"
    placeholder="Search items"
    bind:value={text}
    oninput={run}
  />
  <div class="flex flex-wrap gap-2">
    <Button
      class="sort-score"
      variant={order === "score" ? "default" : "outline"}
      onclick={() => {
        order = "score";
        run();
      }}>Top scores</Button
    >
    <Button
      class="sort-name"
      variant={order === "name" ? "default" : "outline"}
      onclick={() => {
        order = "name";
        run();
      }}>By name</Button
    >
  </div>
  <label class="flex items-center gap-2 text-sm">
    <input
      class="worker-main"
      type="checkbox"
      bind:checked={isMain}
      onchange={run}
    />
    Run on the main thread
  </label>
  <p class="worker-status text-sm text-muted-foreground">
    {#if result == null || result.id !== pending}
      Searching…
    {:else}
      {result.count.toLocaleString("en-US")} matches in {result.elapsed} ms
    {/if}
  </p>
  <ol class="flex flex-col text-sm">
    {#each result?.items ?? [] as item (item.id)}
      <li class="worker-item flex justify-between border-b border-border py-2">
        <span>{item.name}</span>
        <span class="text-muted-foreground">{item.score}</span>
      </li>
    {:else}
      <li class="py-2 text-muted-foreground">No matches</li>
    {/each}
  </ol>
</section>
