<div class="flex items-center w-fit mx-auto gap-2">
  <button
    class="cursor-pointer p-2 text-neutral-800 opacity-80 transition-opacity hover:opacity-100 active:opacity-100 dark:text-neutral-50"
    onclick={() => {}}
  >
    <sn-icon
      name="sf:plus.diamond"
      size={20}
      weight="semibold"
      label="Suggest a word"
    />
  </button>
  <button
    class="cursor-pointer p-2 text-neutral-800 opacity-80 transition-opacity hover:opacity-100 active:opacity-100 dark:text-neutral-50"
    onclick={() => {}}
  >
    <sn-icon
      name="sf:envelope"
      size={20}
      weight="semibold"
      label="Contact us"
    />
  </button>
</div>
<div
  testid="tailwind-text"
  class="@container mt-2 flex flex-col gap-2 rounded-lg border-t border-neutral-300 pt-2 dark:border-neutral-700"
>
  <p boxsizing="border-box" width={160} border={{ width: 2, color: "orange" }}>
    Sized with its border inside
  </p>
  <p
    margin={{ horizontal: "auto" }}
    balanced
    class="text-sm text-neutral-600 dark:text-neutral-300"
  >
    Centered with margin, and balanced across its lines
  </p>
  <p class="self-end text-sm text-neutral-600 dark:text-neutral-300">
    Aligned to the end of the stack
  </p>
  <p class="text-sm text-neutral-600 dark:text-neutral-300">
    Borders take space, like padding
  </p>
</div>
<div class="flex items-start w-fit mt-2 gap-3">
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500"
      testid="original-tile"
      aria-label="Red tile"
    ></div>
    <p class="text-xs">Original</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 grayscale"
      testid="grayscale-tile"
      aria-label="Red tile in grayscale"
    ></div>
    <p class="text-xs">grayscale</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 saturate-50"
    ></div>
    <p class="text-xs">saturate-50</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 hue-rotate-90"
    ></div>
    <p class="text-xs">hue-rotate-90</p>
  </div>
  <div class="flex flex-col items-center w-fit gap-1">
    <div
      class="flex flex-col items-center justify-center gap-0.5 h-12 w-12 rounded-lg bg-red-500 invert"
    ></div>
    <p class="text-xs">invert</p>
  </div>
</div>
<div class="relative mt-2">
  <div class="flex items-center w-fit gap-4">
    <div class="size-16 rounded-full" background="orange"></div>
    <div class="size-16 rounded-full" background="teal"></div>
    <div class="size-16 rounded-full" background="purple"></div>
  </div>
  <p
    class="absolute inset-x-0 top-4 mx-auto w-fit rounded-xl bg-white/30 px-4 py-2 backdrop-blur-md"
    testid="frosted-glass"
  >
    Frosted with backdrop-blur-md
  </p>
</div>
<p
  testid="uppercase-caption"
  class="mt-2 text-xs font-semibold tracking-wide text-neutral-600 uppercase dark:text-neutral-400"
>
  Uppercase with Tailwind
</p>
