<script lang="ts">
  import { longpress } from "@sveltenative/core/gestures";

  let taps = $state(0);
  let presses = $state(0);
  let knob = $state(0);
  let knobStart: number | null = null;
  let scrolled = $state(0);
  let lifted = $state(false);
  let drags = $state(0);
  let lift = $state({ x: 0, y: 0 });
  let liftStart: { x: number; y: number } | null = null;
  const priorities = ["normal", "high", "simultaneous"] as const;
  let priority: (typeof priorities)[number] = $state("normal");
  let outer = $state(0);
  let inner = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-start gap-4 w-full p-4">
    <p font="headline">Tap or hold</p>
    <p
      testid="conflict-card"
      padding
      background="mint"
      color="black"
      radius={8}
      onclick={() => (taps += 1)}
      {@attach longpress(() => (presses += 1), { duration: 250 })}
    >
      Tap or hold the card
    </p>
    <p testid="conflict-result" font="caption" color="secondary">
      Taps: {taps}, long presses: {presses}
    </p>
    <p font="headline">Drag inside a scroll view</p>
    <div
      class="overflow-x-auto self-stretch"
      onscroll={({ detail: scroll }) => (scrolled = Math.round(scroll.x))}
    >
      <div class="flex items-center gap-2 w-fit p-4">
        <div
          class="size-14 rounded-full"
          testid="knob"
          touchaction="none"
          aria-label="Knob"
          background="blue"
          onpointerdown={(event) => (knobStart = event.clientX)}
          onpointermove={(event) => {
            if (knobStart != null) knob = Math.round(event.clientX - knobStart);
          }}
          onpointerup={() => (knobStart = null)}
        ></div>
        {#each Array.from({ length: 10 }, (_, index) => index + 1) as item (item)}
          <p padding background="quaternarySystemFill" radius={8}>{item}</p>
        {/each}
      </div>
    </div>
    <p testid="knob-result" font="caption" color="secondary">
      Knob distance: {knob}, scroll distance: {scrolled}
    </p>
    <p font="headline">A tap inside a tap</p>
    <select
      class="w-full"
      value={priority}
      variant="segmented"
      onchange={(event) =>
        (priority =
          priorities.find((name) => name === event.currentTarget.value) ??
          priority)}
    >
      <option value="normal">Normal</option>
      <option value="high">High</option>
      <option value="simultaneous">Simultaneous</option>
    </select>
    <div
      class="flex flex-col items-center gap-0.5 w-fit p-4"
      background="mint"
      color="black"
      radius={8}
      ios:gesture={{ priority }}
      onclick={() => (outer += 1)}
    >
      <p
        testid="inner-card"
        padding
        background="yellow"
        color="black"
        radius={8}
        onclick={() => (inner += 1)}
      >
        Tap the inner card
      </p>
    </div>
    <p testid="nested-result" font="caption" color="secondary">
      Outer taps: {outer}, inner taps: {inner}
    </p>
    <p font="headline">Hold, then drag</p>
    <p
      testid="lift-card"
      padding
      background={lifted ? "orange" : "yellow"}
      color="black"
      radius={8}
      offset={lift}
      {@attach longpress(() => (lifted = true))}
      onpointerdown={(event) =>
        (liftStart = { x: event.clientX, y: event.clientY })}
      onpointermove={(event) => {
        if (liftStart == null || !lifted) return;
        drags += 1;
        lift = {
          x: event.clientX - liftStart.x,
          y: event.clientY - liftStart.y,
        };
      }}
      onpointerup={() => {
        if (lifted) drags += 1;
        liftStart = null;
        lifted = false;
        lift = { x: 0, y: 0 };
      }}
      onpointercancel={() => {
        liftStart = null;
        lifted = false;
        lift = { x: 0, y: 0 };
      }}
    >
      Hold, then drag
    </p>
    <p testid="lift-result" font="caption" color="secondary">
      Picked up: {lifted ? "yes" : "no"}, drag events: {drags}
    </p>
  </div>
</div>
