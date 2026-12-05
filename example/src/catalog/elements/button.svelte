<script lang="ts">
  let count = $state(0);
</script>

<div class="flex flex-col items-center gap-3 w-full">
  <p font="largeTitle" weight="bold">{count}</p>
  <button variant="prominent" onclick={() => count++}>Add one</button>
  <button
    variant="bordered"
    bordershape="capsule"
    repeat
    onclick={() => count++}
  >
    Hold to keep adding
  </button>
  <button variant="glass" role="destructive" onclick={() => (count = 0)}
    >Reset</button
  >
  <button
    pressed={{
      scale: 0.95,
      opacity: 0.8,
      "ios:color-multiply": "#dddddd",
      shadow: false,
      animation: "snappy",
    }}
    hovered={{
      brightness: 0.1,
      shadow: { color: "#00000033", radius: 8, y: 4 },
      animation: {
        type: "timingCurve",
        curve: [0.42, 0, 0.58, 1],
        duration: 200,
      },
    }}
    onclick={() => count++}
  >
    <p
      color="white"
      background="#1d4ed8"
      radius={8}
      shadow={{ color: "#00000026", radius: 2, y: 1 }}
      padding={{ horizontal: 16, vertical: 8 }}
    >
      Press feedback
    </p>
  </button>
  <button onclick={() => count++}>
    <div class="relative inline-flex">
      <div
        class="flex items-center gap-2 w-fit px-4 py-3"
        background="white"
        radius={12}
        shadow={{ color: "#00000033", radius: 6, y: 3 }}
        pressed={{ shadow: false }}
        hovered={{ "ios:lighten": 0.125 }}
      >
        <p color="black" pressed={{ color: "red" }}>Nested press</p>
        <sn-icon name="sf:arrow.right" hovered={{ offset: { x: 2 } }} />
      </div>
      <div
        class="absolute inset-0 rounded-xl"
        background="clear"
        boxshadow={{ inset: true, y: 2, blur: 6, color: "#00000026" }}
        opacity={0}
        pressed={{ opacity: 1 }}
      ></div>
    </div>
  </button>
  <p
    testid="untracked-press"
    padding
    font="caption"
    color="secondary"
    pressed={{ color: "red" }}
  >
    This text has pressed styles, but nothing tracks presses on it, so Debug
    builds show a warning on the left edge of the screen.
  </p>
</div>
