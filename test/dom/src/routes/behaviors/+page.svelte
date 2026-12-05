<script lang="ts">
  import type { ScrollPhaseValue, Size } from "@sveltenative/core";

  type Sizes = Record<string, Size | undefined>;

  const rows = Array.from({ length: 20 }, (_, index) => index + 1);

  let isShown = $state(true);
  let isWide = $state(false);
  const sizes: Sizes = $state({});
  let resizes = $state(0);
  let top: string | number | null = $state(null);
  let topChanges = $state(0);
  let isLocked = $state(false);
  const phases: Array<ScrollPhaseValue> = $state([]);
  let field: string | number | null = $state(null);
  let focusChanges = $state(0);
  let isTrackFocused = $state(false);
  let isNameFocused = $state(false);
  let clicks = $state(0);
  let attached = $state("");

  function measure(name: string): (event: CustomEvent<Size>) => void {
    return (event) => {
      resizes += 1;
      sizes[name] = event.detail;
    };
  }
</script>

<button testid="toggle-shown" onclick={() => (isShown = !isShown)}
  >Toggle shown</button
>
<button testid="toggle-wide" onclick={() => (isWide = !isWide)}
  >Toggle wide</button
>
<p testid="resizes">{resizes}</p>
<p testid="sizes">{JSON.stringify(sizes)}</p>
{#if isShown}
  <div
    class="flex flex-col items-center gap-0.5"
    testid="resized-column"
    onresize={measure("column")}
  >
    <p>Stack</p>
  </div>
  <div
    class="flex items-center"
    testid="row"
    style="width: fit-content"
    onresize={measure("row")}
  >
    <div style="width: 50px; height: 20px"></div>
    {#if isWide}<div style="width: 100px; height: 30px"></div>{/if}
  </div>
  <div
    testid="sized-box"
    style="width: 120.5px; height: 40px; border: 2px solid"
    padding={10}
    onresize={measure("div")}
  ></div>
{/if}

<div
  class="flex flex-col items-center gap-0.5"
  testid="clickable"
  aria-label="Clickable stack"
  onclick={() => (clicks += 1)}
  {@attach (element) => {
    attached = element.className;
  }}
>
  <p testid="clicks">{clicks}</p>
  <p testid="attached">{attached}</p>
</div>

<button testid="show-15" onclick={() => (top = 15)}>Show 15</button>
<button testid="show-card" onclick={() => (top = "card")}>Show card</button>
<button testid="lock" onclick={() => (isLocked = !isLocked)}>Lock</button>
<p testid="top">{JSON.stringify(top)} {typeof top}</p>
<p testid="top-changes">{topChanges}</p>
<p testid="phases">{phases.map((entry) => entry.phase).join(" ")}</p>
<p testid="velocities">
  {phases.filter((entry) => entry.velocity != null).length}
</p>
<div
  testid="rows"
  class="flex h-40 flex-col gap-2 overflow-y-auto p-4"
  bind:scrollid={top}
  scrolldisabled={isLocked}
  onscrollidchange={() => (topChanges += 1)}
  onsnscrollphase={({ detail }) => phases.push(detail)}
>
  {#each rows as row (row)}
    {#if row === 10}
      <div
        class="flex flex-col items-center gap-0.5 w-fit"
        testid="row-card"
        tag="card"
      >
        <p>Card</p>
      </div>
    {/if}
    <p testid="row-{row}" tag={row}>Row {row}</p>
  {/each}
</div>

<p testid="field">{JSON.stringify(field)} {typeof field}</p>
<p testid="focus-changes">{focusChanges}</p>
<button testid="edit-email" onclick={() => (field = "email")}>Edit email</button
>
<button testid="edit-code" onclick={() => (field = 1)}>Edit code</button>
<button testid="done" onclick={() => (field = null)}>Done</button>
<div
  class="flex flex-col items-center gap-0.5"
  testid="form"
  bind:focus={
    () => field,
    (value) => {
      field = value;
      focusChanges += 1;
    }
  }
>
  <input testid="email" aria-label="Email" focusid="email" />
  <input testid="password" aria-label="Password" focusid="password" />
  <div class="flex items-center gap-2" focusid={1}>
    <input testid="code" aria-label="Code" />
  </div>
</div>
<input testid="outside" aria-label="Outside" />

<p testid="track-focused">{isTrackFocused}</p>
<button testid="focus-track" onclick={() => (isTrackFocused = true)}
  >Focus the track</button
>
<button testid="blur-track" onclick={() => (isTrackFocused = false)}
  >Blur the track</button
>
<div
  testid="track"
  role="button"
  focusable
  focused={isTrackFocused}
  onfocus={() => (isTrackFocused = true)}
  onblur={() => (isTrackFocused = false)}
>
  Track
</div>
<p testid="name-focused">{isNameFocused}</p>
<button testid="focus-name" onclick={() => (isNameFocused = true)}
  >Focus the name</button
>
<input testid="name" aria-label="Name" bind:focused={isNameFocused} />
