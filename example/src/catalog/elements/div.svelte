<script lang="ts">
  import { untrack } from "svelte";
  import { withAnimation } from "@sveltenative/core";

  const tiles = ["One", "Two", "Three"];
  const colors = [
    "red",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
  ] as const;
  let isRow = $state(false);
  let created = $state(0);
  let offset = $state(0);
  let column = $state<HTMLElement | null>(null);
  let locked = $state(false);
  let phase = $state("idle");
  let lastShown = $state(0);
  let topRow: string | number | null = $state(null);
  const letters = ["A", "B", "C", "D"];
  const numbers = Array.from({ length: 12 }, (_, index) => index + 1);
  const cards = Array.from({ length: 50 }, (_, index) => index + 1);
  const plans = [
    { name: "Basic", price: "Free" },
    { name: "Pro", price: "$4.99" },
  ];
  const cells = Array.from({ length: 90 }, (_, index) => index + 1);
  const tags = ["Svelte", "SwiftUI", "Layout", "Wrapping rows", "Spacing"];
</script>

<article class="flex flex-col gap-3">
  <header class="flex items-center gap-2">
    <div class="size-8 shrink-0 rounded-full bg-blue-500"></div>
    <p class="grow font-semibold">Ada Lovelace</p>
    <p class="text-gray-600 dark:text-gray-400">1815</p>
  </header>
  <section class="grid grid-cols-3 gap-2">
    <div class="col-span-full rounded-md bg-gray-200 p-2 dark:bg-gray-800">
      <p>Analyst</p>
    </div>
    <div class="rounded-md bg-gray-200 p-2 dark:bg-gray-800"><p>Poet</p></div>
    <div class="col-span-2 rounded-md bg-gray-200 p-2 dark:bg-gray-800">
      <p>Mathematician</p>
    </div>
  </section>
  <div class="flex flex-wrap gap-x-2 gap-y-3" testid="tags">
    {#each tags as tag (tag)}
      <p class="rounded-lg bg-blue-700 px-2.5 py-1.5 text-white">{tag}</p>
    {/each}
  </div>
  <div class="flex items-center gap-2 w-full">
    <p>Total</p>
    <div class="flex-1"></div>
    <p class="font-semibold" testid="total-price">$42.00</p>
  </div>
  <div class="grid grid-cols-[auto_auto] justify-items-start gap-x-6 gap-y-2">
    <p class="font-semibold">Plan</p>
    <p class="font-semibold" testid="price-heading">Price</p>
    {#each plans as plan (plan.name)}
      <p>{plan.name}</p>
      <p testid="plan-price">{plan.price}</p>
    {/each}
  </div>
  <div
    class="grid h-48 grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2 overflow-y-auto"
    testid="cells"
  >
    {#each cells as cell (cell)}
      <p
        class="h-16 rounded-lg bg-teal-700 p-2 font-bold text-white"
        testid="cell-{cell}"
      >
        {cell}
      </p>
    {/each}
  </div>
  <div class="@container flex flex-col gap-2">
    <div class="flex flex-col gap-2 @sm:flex-row">
      <button variant="bordered">Save the draft</button>
      <button variant="prominent">Publish it now</button>
    </div>
    <p testid="container-note" class="text-sm text-gray-600 dark:text-gray-400">
      The buttons sit side by side when their container is at least 384 points
      wide.
    </p>
  </div>
  <div class="flex flex-col items-start gap-2">
    <button
      variant="bordered"
      onclick={() => withAnimation(() => (isRow = !isRow), "bouncy")}
      >Switch layout</button
    >
    <div class={isRow ? "flex gap-3" : "flex flex-col gap-3"}>
      {#each tiles as tile (tile)}
        <p
          class="min-h-16 min-w-16 rounded-lg bg-indigo-600 p-2 text-white"
          testid="tile-{tile}"
          {@attach () => {
            untrack(() => created++);
          }}
        >
          {tile}
        </p>
      {/each}
    </div>
    <p class="text-gray-600 dark:text-gray-400" testid="tiles-created">
      Tiles created: {created}
    </p>
  </div>
  <div
    class="flex gap-3 overflow-x-auto"
    snap="view"
    indicators={false}
    ios:safe-area-padding={{ horizontal: 16 }}
    onscroll={({ detail: scroll }) => (offset = Math.round(scroll.x))}
  >
    {#each colors as color (color)}
      <div class="w-55 h-35 rounded-[20px]" background={color}></div>
    {/each}
  </div>
  <p font="caption" color="secondary">Scrolled {offset} points</p>
  <div class="flex gap-3">
    <button
      variant="bordered"
      onclick={() => column?.scrollTo({ top: 0, behavior: "smooth" })}
      >Top</button
    >
    <button variant="bordered" onclick={() => column?.scrollTo({ top: 400 })}
      >Offset 400</button
    >
    <button variant="bordered" onclick={() => (locked = !locked)}>
      {locked ? "Unlock" : "Lock"}
    </button>
  </div>
  <div class="flex items-center gap-3">
    <button variant="bordered" onclick={() => (topRow = 15)}>Show row 15</button
    >
    <p testid="scroll-top" font="caption" color="secondary">
      Top row: {topRow ?? "none"}
    </p>
  </div>
  <div
    bind:this={column}
    class="flex h-40 flex-col gap-2 overflow-y-auto p-4"
    testid="rows"
    bind:scrollid={topRow}
    scrolldisabled={locked}
    onsnscrollphase={({ detail: event }) => (phase = event.phase)}
  >
    {#each Array.from({ length: 20 }, (_, index) => index + 1) as row (row)}
      <p
        tag={row}
        padding
        background="secondarySystemBackground"
        radius={8}
        {@attach (shown) => {
          const observer = new IntersectionObserver(([entry]) => {
            if (entry?.isIntersecting === true) lastShown = row;
          });
          observer.observe(shown);
          return () => observer.disconnect();
        }}
      >
        Row {row}
      </p>
    {/each}
  </div>
  <p font="caption" color="secondary">
    Phase: {phase}. Last row shown: {lastShown}.
  </p>
  <div
    class="grid h-60 grid-flow-col grid-rows-3 gap-3 overflow-x-auto p-4"
    indicators={false}
  >
    {#each cells as cell (cell)}
      <p class="size-16 rounded-lg bg-emerald-200 p-2">{cell}</p>
    {/each}
  </div>
  <div class="flex gap-3 overflow-x-auto p-4" indicators={false}>
    {#each cards as card (card)}
      <div
        class="flex size-24 items-center justify-center rounded-2xl bg-orange-500"
        testid="card-{card}"
      >
        <p class="text-2xl font-bold text-white">{card}</p>
      </div>
    {/each}
  </div>
  <div class="flex h-60 flex-col gap-2 overflow-y-auto" lazy testid="letters">
    {#each letters as letter (letter)}
      <sn-section>
        <header class="sticky top-0">
          <p
            font="headline"
            padding={8}
            maxwidth="infinity"
            framealignment="leading"
            background="bar"
          >
            {letter}
          </p>
        </header>
        {#each numbers as number (number)}
          <p class="px-2">{letter}{number}</p>
        {/each}
      </sn-section>
    {/each}
  </div>
</article>
