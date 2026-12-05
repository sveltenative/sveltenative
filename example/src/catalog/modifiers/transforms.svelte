<script lang="ts">
  const cards = ["orange", "pink", "purple", "teal"] as const;
  let taps = $state(0);
</script>

<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-8 w-full p-4">
    <div class="flex items-center gap-8 w-fit">
      <div class="size-15 rounded-lg" background="orange" rotation={30}></div>
      <div
        class="size-15 rounded-lg"
        background="pink"
        rotation={-15}
        rotationanchor="bottomLeading"
      ></div>
      <div
        class="size-15 rounded-lg"
        background="purple"
        scale={{ x: 1.2, y: 0.8 }}
        scaleanchor="bottom"
      ></div>
    </div>
    <div
      class="relative"
      width={200}
      height={80}
      background="quaternarySystemFill"
      radius={12}
    >
      <div
        class="absolute size-6 rounded-full"
        background="teal"
        position={{ x: 40, y: 40 }}
      ></div>
      <div
        class="absolute inset-0 m-auto size-6 rounded-full"
        background="teal"
        offset={{ x: 40 }}
      ></div>
    </div>
    <img
      src="asset:Logo"
      fit="fill"
      width={80}
      height={80}
      clipshape="circle"
      alt="Svelte Native logo"
    />
    <div class="flex items-center gap-16 w-fit py-5">
      <div class="flex flex-col items-center gap-8 w-fit">
        <div
          class="flex flex-col items-center justify-center gap-0.5"
          width={60}
          height={60}
          background="quaternarySystemFill"
          testid="unclipped-box"
          aria-label="Circle that overflows its box"
        >
          <div
            class="size-[50px] rounded-full"
            background="orange"
            scale={2}
          ></div>
        </div>
        <p font="caption">Not clipped</p>
      </div>
      <div class="flex flex-col items-center gap-8 w-fit">
        <div
          class="flex flex-col items-center justify-center gap-0.5"
          width={60}
          height={60}
          background="quaternarySystemFill"
          clipped
          testid="clipped-box"
          aria-label="Circle clipped to its box"
        >
          <div
            class="size-[50px] rounded-full"
            background="orange"
            scale={2}
          ></div>
        </div>
        <p font="caption">Clipped</p>
      </div>
    </div>
    <div
      class="overflow-x-auto self-stretch"
      snap="view"
      indicators={false}
      ios:safe-area-padding={{ horizontal: 16 }}
    >
      <div class="flex items-center gap-3 w-fit" testid="transform-cards">
        {#each cards as color (color)}
          <div
            class="flex flex-col items-center justify-center gap-0.5"
            width={160}
            height={100}
            background={color}
            radius={16}
            scrolltransition={{ opacity: [0.3, 1], scale: [0.85, 1] }}
          >
            <p
              font="headline"
              color="black"
              parallax={{ axis: "horizontal", factor: 0.3 }}
            >
              {color}
            </p>
          </div>
        {/each}
      </div>
    </div>
    <div
      class="flex items-center gap-2 w-full p-4"
      ios:content-shape="rectangle"
      onclick={() => taps++}
    >
      <p>Tap anywhere in this row</p>
      <div class="flex-1"></div>
      <p>{taps}</p>
    </div>
  </div>
</div>
