<script lang="ts">
  import { flushSync, onMount } from "svelte";
  import { stats } from "@sveltenative/core";
  import { nativeModule } from "@sveltenative/core/native";

  const ROWS = 1000;
  const QUIET = 4_000_000;
  const diagnostics = nativeModule("diagnostics");
  const instructions = async () => Number(await diagnostics.instructions());
  const allocations = async () => Number(await diagnostics.allocations());
  const nextFrame = async () => Number(await diagnostics.frame());
  const settle = async (milliseconds: number) => {
    const counts: unknown = await diagnostics.settle(milliseconds);
    const [framed, settled] = Array.isArray(counts) ? counts.map(Number) : [];
    return { framed: framed ?? NaN, settled: settled ?? NaN };
  };
  const millions = (value: number) => (value / 1_000_000).toFixed(1);

  let rows = $state<Array<{ id: number; label: string; done: boolean }>>([]);
  let rotorRows = $state<typeof rows>([]);
  let page = $state<"page" | "page-flex" | null>(null);
  let entries = $state<Array<{ id: number; title: string; body: string }>>([]);
  let text = $state("");
  let status = $state("Starting");
  let field: { id: number } | undefined;
  let nextId = 1;
  let pass = "cold";
  let collected = 0;

  const wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  const ms = (value: number) => `${value.toFixed(1)}ms`;

  function makeRows(count: number) {
    const created: typeof rows = [];
    for (let index = 0; index < count; index++) {
      const id = nextId++;
      created.push({ id, label: `Row ${id}`, done: id % 3 === 0 });
    }
    return created;
  }

  async function quiet() {
    await wait(400);
    for (let attempt = 0; attempt < 150; attempt++) {
      const before = await instructions();
      await wait(200);
      if ((await instructions()) - before < QUIET) return;
    }
  }

  async function measure(name: string, change: () => void) {
    status = name;
    const uncollected = await instructions();
    __nativeGC();
    collected += ((await instructions()) - uncollected) / 1_000_000;
    await quiet();
    __nativeStats();
    __nativeWatchFrames(2000);
    const before = { ...stats };
    await diagnostics.mark(`${name} start`);
    const allocated = await allocations();
    const counted = await instructions();
    const start = __nativeNow();
    flushSync(change);
    const svelte = __nativeNow() - start;
    const { framed, settled } = await settle(600);
    const minstr = (settled - counted) / 1_000_000;
    const allocs = (await allocations()) - allocated;
    await diagnostics.mark(`${name} end`);
    const native = __nativeStats();
    console.log(
      [
        `BENCH ${name.padEnd(12)}`,
        `pass=${pass}`,
        `svelte=${ms(svelte)}`,
        `serialize=${ms(stats.serializeMs - before.serializeMs)}`,
        `swift=${ms(native.applyMs)}`,
        `ops=${stats.ops - before.ops}`,
        `kb=${((stats.bytes - before.bytes) / 1024).toFixed(0)}`,
        `minstr=${minstr.toFixed(1)}`,
        `frame=${millions(framed - counted)}`,
        `allocs=${allocs}`,
        `maxFrame=${ms(native.maxFrameGapMs)}`,
      ].join(" "),
    );
  }

  async function scroll(name: string) {
    status = name;
    await wait(400);
    await diagnostics.mark(`${name} start`);
    const report = String(await diagnostics.scroll(10_000, 2));
    await diagnostics.mark(`${name} end`);
    const result = JSON.parse(report) as Record<string, number>;
    console.log(
      [
        `BENCH ${name.padEnd(12)}`,
        `pass=${pass}`,
        ...Object.entries(result).map(([key, value]) => `${key}=${value}`),
      ].join(" "),
    );
  }

  async function typing() {
    status = "typing";
    await wait(400);
    __nativeStats();
    __nativeWatchFrames(2000);
    const latencies: Array<number> = [];
    for (const character of "Svelte Native") {
      const start = __nativeNow();
      if (field != null) __svelteDispatch(field.id, "input", text + character);
      await wait(0);
      latencies.push(stats.lastCommitEnd - start);
      await wait(50);
    }
    latencies.sort((a, b) => a - b);
    const native = __nativeStats();
    console.log(
      [
        `BENCH ${"typing".padEnd(12)}`,
        `median=${ms(latencies[Math.floor(latencies.length / 2)] ?? 0)}`,
        `max=${ms(latencies.at(-1) ?? 0)}`,
        `maxFrame=${ms(native.maxFrameGapMs)}`,
      ].join(" "),
    );
  }

  async function churn() {
    status = "churn";
    for (let round = 0; round < 5; round++) {
      flushSync(() => (rows = makeRows(ROWS)));
      await wait(150);
      flushSync(() => (rows = []));
      await wait(150);
    }
    for (let round = 0; round < 6; round++) {
      __nativeGC();
      const garbage: Array<Array<number>> = [];
      for (let index = 0; index < 200; index++)
        garbage.push(new Array(10_000).fill(index));
      await wait(500);
    }
    console.log(
      `BENCH ${"churn".padEnd(12)} created=${nextId - 1} rows, live-js=${stats.live} native-nodes=${__nativeStats().nodes}`,
    );
  }

  function collections(name: string) {
    console.log(
      `BENCH ${name.padEnd(12)} pass=${pass} minstr=${collected.toFixed(1)}`,
    );
    collected = 0;
  }

  function cpu() {
    const start = __nativeNow();
    let value = 0;
    for (let index = 0; index < 5_000_000; index++) {
      value = (value + index * 7) % 1_000_003;
    }
    console.log(
      `BENCH ${"cpu-loop".padEnd(12)} ${ms(__nativeNow() - start)} (${value})`,
    );
  }

  onMount(() => {
    void (async () => {
      console.log(
        `BENCH ${"launch".padEnd(12)} frame=${millions(await nextFrame())}`,
      );
      await wait(1000);
      cpu();
      for (pass of ["cold", "warm"]) {
        await measure("create", () => (rows = makeRows(ROWS)));
        await measure("update-all", () => {
          for (const row of rows) row.label += "!";
        });
        await measure("update-one", () => {
          const row = rows[Math.floor(rows.length / 2)];
          if (row != null) row.label = "Changed";
        });
        await measure("toggle-all", () => {
          for (const row of rows) row.done = !row.done;
        });
        await measure("reverse", () => rows.reverse());
        await measure("append-one", () => rows.push(...makeRows(1)));
        await scroll("scroll");
        if (pass === "warm") await typing();
        await measure("clear", () => (rows = []));
        collections("collections");
      }
      await measure("idle", () => {});
      await churn();
      for (const kind of ["page", "page-flex"] as const) {
        flushSync(() => (page = kind));
        await wait(500);
        for (pass of ["cold", "warm"]) {
          await measure(`${kind}-create`, () => {
            entries = Array.from({ length: 300 }, (_, index) => ({
              id: index,
              title: `Entry ${index}`,
              body: `The meaning of entry ${index}, with a few more words to wrap.`,
            }));
          });
          await scroll(`${kind}-scroll`);
          await measure(`${kind}-update`, () => {
            for (const entry of entries) entry.title += "!";
          });
          await measure(`${kind}-update-one`, () => {
            const entry = entries[150];
            if (entry != null) entry.title = "Changed";
          });
          await measure(`${kind}-clear`, () => (entries = []));
          collections(`${kind}-collections`);
        }
        flushSync(() => (page = null));
        await wait(500);
      }
      for (pass of ["cold", "warm"]) {
        await measure("rotor-create", () => (rotorRows = makeRows(ROWS)));
        await measure("rotor-reverse", () => rotorRows.reverse());
        await measure("rotor-append-one", () => rotorRows.push(...makeRows(1)));
        await measure("rotor-clear", () => (rotorRows = []));
        collections("rotor-collections");
      }
      status = "Done";
      console.log("BENCH done");
    })();
  });
</script>

<sn-stack>
  <sn-screen title="Benchmark">
    {#if page === "page"}
      <div class="overflow-y-auto">
        <div class="flex flex-col items-start gap-3 w-fit p-4">
          <p font="headline">{status}</p>
          {#each entries as entry (entry.id)}
            <div class="flex flex-col items-start gap-1 w-fit">
              <p font="headline">{entry.title}</p>
              <p color="secondary">{entry.body}</p>
              <div class="flex items-center gap-1.5 w-fit">
                <sn-icon name="sf:book" />
                <p font="caption">Source {entry.id}</p>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {:else if page === "page-flex"}
      <div class="overflow-y-auto">
        <div class="page">
          <p font="headline">{status}</p>
          {#each entries as entry (entry.id)}
            <div class="entry">
              <p font="headline">{entry.title}</p>
              <p color="secondary">{entry.body}</p>
              <div class="meta">
                <sn-icon name="sf:book" />
                <p font="caption">Source {entry.id}</p>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {:else}
      <sn-list>
        <p font="headline">{status}</p>
        <input
          value={text}
          oninput={(event) => (text = event.currentTarget.value)}
          {@attach (node) => {
            field = node as unknown as { id: number };
          }}
        />
        {#each rows as row (row.id)}
          <div class="flex items-center gap-2 w-full">
            <p>{row.label}</p>
            <div class="flex-1"></div>
            <label
              ><input
                type="checkbox"
                checked={row.done}
                onchange={(event) => (row.done = event.currentTarget.checked)}
              /></label
            >
          </div>
        {/each}
        {#each rotorRows as row (row.id)}
          <div class="flex items-center gap-2 w-full" ios:rotor="Rows">
            <p>{row.label}</p>
            <div class="flex-1"></div>
            <label
              ><input
                type="checkbox"
                checked={row.done}
                onchange={(event) => (row.done = event.currentTarget.checked)}
              /></label
            >
          </div>
        {/each}
      </sn-list>
    {/if}
  </sn-screen>
</sn-stack>

<style>
  .page {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    width: fit-content;
    padding: 16px;
  }

  .entry {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    width: fit-content;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    width: fit-content;
  }
</style>
