<script lang="ts">
  import { longpress } from "@sveltenative/core/gestures";
  import { drag as dragSignal } from "@sveltenative/core/signals";

  const knob = dragSignal({ release: "bouncy" });
  let touches = $state<Array<string>>([]);
  let covered = $state(false);
  let vanished = $state(false);
  let last = $state("Try a gesture");
  let drag = $state({ x: 0, y: 0 });
  let dragStart: { x: number; y: number } | null = null;
  let zoom = $state(1);
  let angle = $state(0);
  let hovered = $state("Move the pointer over the box");
  let shown = $state(0);
  let taps = $state(0);
  let widest = $state(0);
  let layeredTouches = $state(0);
  let hollowTouches = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-5 w-full p-4">
    <p font="headline">{last}</p>
    <div
      class="flex flex-col items-center gap-0.5 box-content p-4"
      testid="press-card"
      width={200}
      background="mint"
      color="black"
      radius={8}
      pressed={{ width: 280 }}
      onresize={({ detail: size }) =>
        (widest = Math.max(widest, Math.round(size.width)))}
      onclick={() => (taps += 1)}
    >
      <p>Press the card</p>
    </div>
    <p testid="press-result" font="caption" color="secondary">
      Taps: {taps}, widest: {widest}
    </p>
    <div class="grid place-items-center self-stretch">
      <p
        testid="covered-text"
        class="col-start-1 row-start-1"
        padding
        background="yellow"
        color="black"
        radius={8}
        onclick={() => (last = "Under the cover")}
      >
        Tap under the cover
      </p>
      <div
        class="col-start-1 row-start-1 w-45 h-11 rounded-lg"
        background="red"
        opacity={0.3}
        hittestable={false}
        onclick={() => (last = "Cover")}
      ></div>
    </div>
    <p
      padding
      width={240}
      background="quaternarySystemFill"
      radius={8}
      onpointerenter={() => (hovered = "Entered the box")}
      onpointermove={(event) =>
        (hovered = `At ${Math.round(event.offsetX)}, ${Math.round(event.offsetY)}`)}
      onpointerleave={() => (hovered = "Left the box")}
    >
      {hovered}
    </p>
    <div class="flex items-center gap-3 w-fit">
      <p
        padding
        background="yellow"
        color="black"
        radius={8}
        ios:tap-count={2}
        onclick={() => (last = "Double tap")}
      >
        Double-tap me
      </p>
      <p
        padding
        background="orange"
        color="black"
        radius={8}
        {@attach longpress(() => (last = "Long press"), { duration: 1000 })}
      >
        Hold me
      </p>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5 touch-none"
      width={240}
      height={120}
      background="quaternarySystemFill"
      radius={16}
      onpointerdown={(event) =>
        (dragStart = { x: event.clientX, y: event.clientY })}
      onpointermove={(event) => {
        if (dragStart != null)
          drag = {
            x: event.clientX - dragStart.x,
            y: event.clientY - dragStart.y,
          };
      }}
      onpointerup={() => {
        dragStart = null;
        drag = { x: 0, y: 0 };
      }}
    >
      <div class="size-12 rounded-full" background="blue" offset={drag}></div>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5 w-fit"
      testid="touch-box"
      minwidth={240}
      minheight={80}
      background="quaternarySystemFill"
      radius={16}
      onpointerdown={() => (touches = ["down"])}
      onpointerup={() => touches.push("up")}
      onpointercancel={() => touches.push("canceled by scrolling")}
    >
      <p>Touch here</p>
    </div>
    <p testid="touch-state">Touch: {touches.join(", ") || "none yet"}</p>
    <button onclick={() => (covered = true)}>Cover the touch box</button>
    <dialog bind:open={covered}>
      <div class="flex flex-col items-center gap-0.5 w-fit p-4">
        <button onclick={() => (covered = false)}>Close</button>
      </div>
    </dialog>
    {#if !vanished}
      <p
        testid="vanishing-box"
        class="touch-none"
        padding
        background="quaternarySystemFill"
        radius={8}
        onpointerdown={() => (vanished = true)}
      >
        Touch to remove this box
      </p>
    {/if}
    <div class="relative" width={240} height={80}>
      <div
        class="flex flex-col items-center justify-center size-full p-4"
        testid="layered-box"
        background="quaternarySystemFill"
        radius={16}
        onpointerdown={() => (layeredTouches += 1)}
      >
        <p>Touch here</p>
      </div>
      <div
        class="flex flex-col items-center gap-0.5 absolute inset-y-0 right-0"
        testid="layered-cover"
        width={120}
        background="orange"
        color="black"
        radius={16}
      >
        <p>Cover</p>
      </div>
    </div>
    <p testid="layered-state">Touches under the layer: {layeredTouches}</p>
    <div
      class="flex flex-col items-center justify-center"
      testid="hollow-box"
      width={240}
      height={80}
      onpointerdown={() => (hollowTouches += 1)}
    >
      <p>Touch the empty space</p>
    </div>
    <p testid="hollow-state">Touches on the empty space: {hollowTouches}</p>
    <div
      class="flex flex-col items-center justify-center gap-0.5"
      width={240}
      height={80}
    >
      <div
        class="size-10 rounded-full"
        {@attach knob}
        ios:drag-distance={0}
        background="orange"
        offset={knob.translation}
      ></div>
    </div>
    <div
      class="flex flex-col items-center justify-center gap-0.5"
      width={240}
      height={160}
      background="quaternarySystemFill"
      radius={16}
      ongesturestart={() => (last = "Pinch or rotate")}
      ongesturechange={(event) => {
        zoom = event.scale;
        angle = event.rotation;
      }}
      ongestureend={(event) => {
        last = `Scaled ${event.scale.toFixed(1)}×, turned ${Math.round(event.rotation)}°`;
        zoom = 1;
        angle = 0;
      }}
    >
      <div
        class="size-20 rounded-lg"
        background="green"
        scale={zoom}
        rotation={angle}
      ></div>
    </div>
    <div class="overflow-x-auto self-stretch" height={56} indicators={false}>
      <div class="flex items-center gap-2 w-fit p-4">
        {#each Array.from({ length: 12 }, (_, index) => index + 1) as item (item)}
          <p
            padding
            background="#1d4ed8"
            color="white"
            radius={8}
            {@attach (chip) => {
              const observer = new IntersectionObserver(
                ([entry]) => {
                  if (entry?.isIntersecting === true) shown = item;
                },
                { threshold: 0.5 },
              );
              observer.observe(chip);
              return () => observer.disconnect();
            }}
          >
            {item}
          </p>
        {/each}
      </div>
    </div>
    <p font="caption" color="secondary">Last chip seen: {shown}</p>
    <button pressed={{ scale: 0.95 }} hovered={{ opacity: 0.8 }}>
      <p
        padding
        background="#1d4ed8"
        color="white"
        radius={8}
        pressed={{ color: "yellow" }}
      >
        Press or hover
      </p>
    </button>
    <div class="flex items-center gap-3 w-fit">
      <button variant="bordered" ios:hover-effect="lift">Lift</button>
      <button variant="bordered" ios:hover-effect="highlight">Highlight</button>
      <button variant="bordered" ios:hover-effect={false}>No effect</button>
    </div>
  </div>
</div>
