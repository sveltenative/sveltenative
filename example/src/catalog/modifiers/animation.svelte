<script lang="ts">
  import { withAnimation } from "@sveltenative/core";

  const items = $state([1, 2, 3]);
  let saved = $state(false);
  let shifted = $state(false);
  let sprung = $state(false);
  let zoomed = $state(false);
  let count = $state(0);
  let liked = $state(false);
  let grown = $state(false);
  let growth = $state<string | null>(null);
  let noted = $state(false);
  let note = $state("The note is hidden.");
  let badged = $state(false);
  let badge = $state("The badge is hidden.");
  let next = 4;

  function grow(_node: object) {
    return {
      duration: 400,
      css: (t: number) =>
        `opacity: ${String(t)}; transform: scale(${String(0.5 + t / 2)})`,
    };
  }
</script>

<div class="flex flex-col items-center gap-4 w-fit mx-auto p-4">
  <div class="flex items-center gap-2 w-fit" animated animation="snappy">
    {#each items as item (item)}
      <p
        width={40}
        height={40}
        framealignment="center"
        color="white"
        background="#1d4ed8"
        radius={8}
        transition={["scale", "opacity"]}
      >
        {item}
      </p>
    {/each}
  </div>
  <div class="flex items-center gap-2 w-fit">
    <button variant="bordered" onclick={() => items.push(next++)}>Add</button>
    <button variant="bordered" onclick={() => items.shift()}>Remove</button>
  </div>
  <button
    variant="prominent"
    onclick={() => withAnimation(() => (saved = !saved), "bouncy")}
  >
    Save
  </button>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(() => (shifted = !shifted), {
        type: "timingCurve",
        curve: [0.4, 0, 0.2, 1],
        duration: 400,
      })}
  >
    Curved
  </button>
  <div class="flex items-center gap-4 w-fit">
    <p
      minwidth={96}
      minheight={40}
      framealignment="center"
      padding={{ horizontal: 8 }}
      color="white"
      background="#0f766e"
      radius={8}
      offset={{ x: shifted ? 120 : 0 }}
    >
      Curved
    </p>
    <p
      disablesanimations
      minwidth={96}
      minheight={40}
      framealignment="center"
      padding={{ horizontal: 8 }}
      color="white"
      background="#c2410c"
      radius={8}
      offset={{ x: shifted ? 120 : 0 }}
    >
      Instant
    </p>
  </div>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(() => (sprung = !sprung), { stiffness: 170, damping: 8 })}
  >
    Spring
  </button>
  <p
    minwidth={96}
    minheight={40}
    framealignment="center"
    padding={{ horizontal: 8 }}
    color="white"
    background="#be185d"
    radius={8}
    offset={{ x: sprung ? 120 : 0 }}
  >
    Sprung
  </p>
  <div class="flex flex-col items-center gap-3 w-fit" namespace>
    {#if shifted}
      <p
        matchedid="badge"
        font="title"
        color="white"
        background="#7e22ce"
        radius={16}
        padding={16}
      >
        Badge
      </p>
    {:else}
      <p
        matchedid="badge"
        font="caption"
        color="white"
        background="#7e22ce"
        radius={8}
        padding={4}
      >
        Badge
      </p>
    {/if}
  </div>
  <div class="flex items-center gap-4 w-fit">
    <button variant="bordered" onclick={() => count--}>−</button>
    <p
      testid="rolling-count"
      font="title"
      monospaceddigit
      contenttransition="numeric"
    >
      {count}
    </p>
    <button variant="bordered" onclick={() => count++}>+</button>
    <button onclick={() => (liked = !liked)}>
      <sn-icon
        name={liked ? "sf:heart.fill" : "sf:heart"}
        label={liked ? "Unlike" : "Like"}
        color="pink"
        font="title2"
        contenttransition="symbol"
      ></sn-icon>
    </button>
  </div>
  <button
    variant="bordered"
    onclick={() =>
      withAnimation(
        () => (grown = !grown),
        { type: "easeInOut", duration: 1200 },
        () =>
          (growth = grown
            ? "The cards finished growing."
            : "The cards finished shrinking."),
      )}>Grow the cards</button
  >
  {#if growth != null}
    <p testid="growth" font="footnote" color="secondary">{growth}</p>
  {/if}
  <div class="flex items-start gap-3 w-fit">
    {#each [true, false] as grouped (grouped)}
      <div
        class="relative"
        width={grown ? 190 : 130}
        height={grown ? 110 : 60}
        background="#c2410c"
        radius={12}
        geometrygroup={grouped}
      >
        <p
          color="white"
          weight="semibold"
          maxwidth="infinity"
          maxheight="infinity"
          framealignment="topLeading"
          padding={10}
        >
          {grouped ? "Grouped" : "Not grouped"}
        </p>
        {#if grown}
          <p
            class="absolute right-2 bottom-2"
            font="caption"
            weight="bold"
            color="orange"
            background="white"
            radius={6}
            padding={{ horizontal: 8, vertical: 4 }}
            transition="scale"
          >
            New
          </p>
        {/if}
      </div>
    {/each}
  </div>
  <button variant="bordered" onclick={() => (noted = !noted)}>
    {noted ? "Hide the note" : "Show the note"}
  </button>
  <p testid="note-status" font="footnote" color="secondary">{note}</p>
  {#if noted}
    <p
      padding={12}
      background="yellow"
      radius={8}
      in={{ move: "leading" }}
      out="opacity"
      animation={{ type: "easeInOut", duration: 600 }}
      onintroend={() => (note = "The note finished sliding in.")}
      onoutroend={() => (note = "The note finished fading out.")}
    >
      This note slides in and fades out.
    </p>
  {/if}
  <button variant="bordered" onclick={() => (badged = !badged)}>
    {badged ? "Hide the badge" : "Show the badge"}
  </button>
  <p testid="badge-status" font="footnote" color="secondary">{badge}</p>
  {#if badged}
    <p
      padding={12}
      background="mint"
      radius={8}
      transition:grow
      onintrostart={() => (badge = "The badge started growing in.")}
      onoutrostart={() => (badge = "The badge started shrinking away.")}
    >
      This badge grows in and shrinks away.
    </p>
  {/if}
  <button testid="zoom-card" onclick={() => (zoomed = true)}>
    <div
      class="flex items-center gap-3 w-fit p-4"
      background="indigo"
      radius={16}
      matchedtransitionsource="trip"
    >
      <sn-icon name="sf:airplane" font="title2" color="white"></sn-icon>
      <p font="headline" color="white">Zoom into a sheet</p>
    </div>
  </button>
  <dialog bind:open={zoomed} navigationtransition={{ zoom: "trip" }}>
    <div class="flex flex-col items-center gap-3 w-fit p-4">
      <sn-icon name="sf:airplane" font="largeTitle" color="indigo"></sn-icon>
      <p font="title">Zoomed in</p>
      <button variant="bordered" onclick={() => (zoomed = false)}>Close</button>
    </div>
  </dialog>
  {#if saved}
    <p
      in={{ move: "top" }}
      out="opacity"
      animation={{ type: "spring", bounce: 0.4 }}
    >
      Saved!
    </p>
  {/if}
</div>
