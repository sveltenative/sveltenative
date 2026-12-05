<script lang="ts">
  const golden = Math.PI * (3 - Math.sqrt(5));
  const dots = Array.from({ length: 500 }, (_, index) => {
    const radius = 5.6 * Math.sqrt(index);
    const angle = index * golden;
    return {
      color: `hsl(${(index * 0.6) % 360} 80% 55%)` as const,
      index,
      size: 2 + index / 160,
      x: 130 + radius * Math.cos(angle),
      y: 130 + radius * Math.sin(angle),
    };
  });
</script>

<div class="flex flex-col items-start gap-4 w-full p-4">
  <div class="flex items-center gap-4 w-fit">
    <div
      class="h-[100px] w-[160px] rounded-2xl"
      testid="mesh-rectangle"
      aria-label="Mesh gradient"
      background={{
        mesh: [
          "#ff3b30",
          "#ff9500",
          "#ffcc00",
          "#af52de",
          "#ffffff",
          "#34c759",
          "#5856d6",
          "#007aff",
          "#5ac8fa",
        ],
        width: 3,
        points: [
          [0, 0],
          [0.5, 0],
          [1, 0],
          [0, 0.5],
          [0.65, 0.35],
          [1, 0.5],
          [0, 1],
          [0.5, 1],
          [1, 1],
        ],
      }}
    ></div>
    <div class="size-[100px] rounded-full border-4 border-teal-600"></div>
  </div>
  <div class="flex items-center gap-4 w-fit">
    <svg width="100" height="100" viewBox="0 0 24 24" aria-label="Star">
      <path
        d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"
        fill="yellow"
        stroke="orange"
        stroke-width="0.5"
        stroke-linejoin="round"
      />
    </svg>
    <svg width="100" height="100" viewBox="0 0 100 100">
      <circle
        cx="50"
        cy="50"
        r="48"
        fill="none"
        stroke="teal"
        stroke-width="4"
        stroke-linecap="round"
        stroke-dasharray="8 6"
      />
    </svg>
  </div>
  <svg width="260" height="260" viewBox="0 0 260 260" testid="sunflower">
    <title>A sunflower made of 500 dots</title>
    {#each dots as dot (dot.index)}
      <circle cx={dot.x} cy={dot.y} r={dot.size} fill={dot.color} />
    {/each}
  </svg>
  <p font="caption" color="secondary">
    500 circles, drawn in one pass by a single Canvas.
  </p>
</div>
