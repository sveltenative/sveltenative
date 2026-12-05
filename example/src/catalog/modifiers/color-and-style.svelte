<div class="overflow-y-auto">
  <div class="flex flex-col items-center gap-4 w-full p-4">
    <p
      testid="gradient-text"
      font="title"
      weight="bold"
      color={{
        linear: ["#be185d", "#6d28d9"],
        start: "leading",
        end: "trailing",
      }}
    >
      Gradient text
    </p>
    <p
      padding
      background="yellow"
      color="black"
      radius={8}
      border={{ color: "orange", width: 2 }}
    >
      Bordered
    </p>
    <p
      padding
      background="systemBackground"
      radius={12}
      shadow={{ color: "#00000033", radius: 8, y: 4 }}
    >
      Shadow
    </p>
    <div class="flex items-center gap-4 w-fit">
      <p
        padding
        background="yellow"
        color="black"
        radius={16}
        cornerstyle="continuous"
      >
        Continuous
      </p>
      <p
        padding
        background="yellow"
        color="black"
        radius={16}
        cornerstyle="circular"
      >
        Circular
      </p>
    </div>
    <div class="flex items-center gap-4 w-fit" testid="faded-and-blurred">
      <p opacity={0.4}>Faded</p>
      <p blur={2}>Blurred</p>
    </div>
    <div
      class="flex items-center gap-2 w-fit"
      testid="color-effects"
      font="subheadline"
    >
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        brightness={0.3}
      >
        Brighter
      </p>
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        ios:lighten={0.125}
      >
        Lightened
      </p>
      <p
        padding={8}
        background="orange"
        color="black"
        radius={8}
        ios:color-multiply="blue"
      >
        Tinted
      </p>
      <p
        padding={8}
        background="white"
        radius={8}
        blendmode="multiply"
        color="red"
      >
        Multiplied
      </p>
    </div>
    <div class="flex items-start gap-3 w-fit" testid="filter-swatches">
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
        ></div>
        <p font="caption2">Original</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          grayscale
        ></div>
        <p font="caption2">Grayscale</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          saturation={1.8}
        ></div>
        <p font="caption2">Saturated</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          contrast={0.5}
        ></div>
        <p font="caption2">Low contrast</p>
      </div>
    </div>
    <div class="flex items-start gap-3 w-fit" testid="filter-swatches">
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          huerotation={120}
        ></div>
        <p font="caption2">Hue +120°</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          colorinvert
        ></div>
        <p font="caption2">Inverted</p>
      </div>
      <div class="flex flex-col items-center gap-1 w-fit">
        <div
          class="size-14 rounded-xl"
          background={{
            linear: ["orange", "pink", "purple"],
            start: "topLeading",
            end: "bottomTrailing",
          }}
          ios:luminance-to-alpha
        ></div>
        <p font="caption2">Luminance</p>
      </div>
    </div>
    <div
      class="flex items-center gap-4 self-stretch p-4"
      background="secondarySystemBackground"
      radius={12}
      hovered={{ "ios:lighten": 0.125 }}
    >
      <p>Lightened on hover</p>
      <div
        class="flex-1 self-stretch rounded-xl"
        background="clear"
        boxshadow={{
          inset: true,
          y: 2,
          blur: 6,
          color: "light-dark(#00000026, #00000080)",
        }}
      ></div>
    </div>
    <p
      padding
      background="white"
      radius={12}
      boxshadow={[
        { y: 4, blur: 6, spread: -1, color: "#0000001a" },
        { y: 2, blur: 4, spread: -2, color: "#0000001a" },
      ]}
    >
      Two-layer box shadow
    </p>
    <p ring={{ width: 2, color: "orange" }} radius={8} padding={8}>Ringed</p>
    <div
      class="w-40 h-10"
      background="indigo"
      mask={[
        {
          linear: [
            { color: "black", location: 0.5 },
            { color: "transparent", location: 1 },
          ],
          angle: 90,
        },
      ]}
    ></div>
    <div
      class="grid place-items-center"
      ios:drawing-group
      width={160}
      height={60}
    >
      {#each Array.from({ length: 24 }, (_, index) => index) as index (index)}
        <div
          class="col-start-1 row-start-1 size-[30px] rounded-full"
          background="purple"
          opacity={0.15}
          offset={{ x: index * 5 - 58, y: Math.sin(index / 3) * 14 }}
        ></div>
      {/each}
    </div>
    <div class="flex items-center gap-3 w-fit">
      <div
        class="flex flex-col items-start justify-center"
        ios:drawing-group
        width={50}
        height={50}
        background="green"
        color="black"
        testid="clipped-group"
      >
        <div class="size-10" background="red" offset={{ x: 30, y: 0 }}></div>
      </div>
      <p font="footnote" color="secondary">
        A drawing group cuts off what's outside its frame
      </p>
    </div>
    <div class="flex items-center gap-2 w-fit" compositinggroup opacity={0.5}>
      <span color="red">Grouped</span> <span color="blue">spans</span>
    </div>
    <button variant="prominent" tint="green" ios:control-size="large">
      Large green button
    </button>
  </div>
</div>
