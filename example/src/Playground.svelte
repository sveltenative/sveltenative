<script lang="ts">
  import { untrack } from "svelte";
  import { stats, withAnimation } from "@sveltenative/core";
  import { announce, onBackground } from "@sveltenative/core/app";
  import { env } from "@sveltenative/core/env";
  import { longpress } from "@sveltenative/core/gestures";
  import {
    files,
    isNativeError,
    nativeModule,
  } from "@sveltenative/core/native";
  import LongList from "./LongList.svelte";
  import Mail from "./Mail.svelte";
  import Produce from "./Produce.svelte";
  import ScrollIntoView from "./ScrollIntoView.svelte";
  import { theme } from "./theme.ts";

  let count = $state(0);
  let badgeHidden = $state(false);
  let seconds = $state(0);
  let name = $state("");
  let editingName = $state(false);
  let showSheet = $state(false);
  let celebrating = $state(false);
  let returns = $state(0);
  let stars = $state<number | null>(null);
  let fetchError = $state<string | null>(null);
  let refreshes = $state(0);
  let showsLayouts = $state(false);
  let showsAccessibility = $state(false);
  let showsLifecycle = $state(false);
  let showsEnvironment = $state(false);
  let showsGestures = $state(false);
  let lastGesture = $state("none yet");
  let cardOffset = $state({ x: 0, y: 0 });
  let dragStart: { x: number; y: number } | null = null;
  let isPinching = false;
  let cardScale = $state(1);
  let cardRotation = $state(0);
  let haptics = $state(0);
  let showsNative = $state(false);
  let longList: "sn-list" | "div" | null = $state(null);
  let place = $state({
    latitude: 41.7886,
    longitude: -87.5987,
    name: "Chicago",
  });
  let mapCenter = $state("not reported yet");
  let photo = $state<string | null>(null);
  let cameraStatus = $state("");
  let savedNote = $state("");
  const camera = nativeModule("camera");

  function base64(bytes: Uint8Array): string {
    let text = "";
    for (let start = 0; start < bytes.length; start += 8192)
      text += String.fromCharCode(...bytes.subarray(start, start + 8192));
    return btoa(text);
  }

  async function takePhoto() {
    try {
      const taken = await camera.takePhoto(640);
      if (taken == null) return;
      photo = `data:image/jpeg;base64,${base64(taken.jpeg)}`;
      cameraStatus = `${taken.width} × ${taken.height}, ${taken.jpeg.byteLength} bytes`;
    } catch (error) {
      if (!isNativeError(error, "camera", "noCamera")) throw error;
      cameraStatus = "This device doesn't have a camera.";
    }
  }

  async function saveNote() {
    await files.writeText("notes/hello.txt", "Hello from Svelte");
    const text = await files.readText("notes/hello.txt");
    const names = await files.list("notes");
    savedNote = `${text ?? ""} (${names.join(", ")})`;
  }
  let showsTicker = $state(false);
  let ticks = $state(0);
  let tickerRuns = $state(0);
  let tickerStatus = $state("Not started yet");

  async function tick(signal: AbortSignal) {
    tickerRuns++;
    const run = tickerRuns;
    ticks = 0;
    while (!signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      if (!signal.aborted) ticks++;
    }
    tickerStatus = `Run ${run} stopped after ${ticks} ticks`;
  }
  let rating = $state(3);
  let showsContent = $state(false);
  let bells = $state(0);
  let imageFailed = $state(false);
  let carouselOffset = $state(0);
  let carouselWidth = $state(0);
  let ratioSize = $state({ width: 0, height: 0 });
  let showsInputs = $state(false);
  let repeats = $state(0);
  let isFavorite = $state(false);
  let email = $state("");
  let password = $state("");
  let price = $state<number | null>(null);
  let notes = $state("");
  let journal = $state("");
  let cappedVolume = $state(0.5);
  let cappedGuests = $state(2);
  let showsPickers = $state(false);
  let toppings = $state<Array<string | number>>(["cheese"]);
  let sides = $state<Array<string | number>>([]);
  let deliveryDays = $state<Array<string>>([]);
  let highlight = $state<`#${string}`>("#FF9500");
  let isPinned = $state(false);
  let sortOrder = $state<string | number>("name");
  let lastAction = $state<string | null>(null);
  let showsPresentations = $state(false);
  let showsCover = $state(false);
  let showsPopover = $state(false);
  let showsInspector = $state(false);
  let confirmsDeletion = $state(false);
  let deleted = $state(false);
  let showsShortSheet = $state(false);
  let showsNavigation = $state(false);
  let showsToolbars = $state(false);
  let showsMail = $state(false);
  let showsSearch = $state(false);
  let showsScrollIntoView = $state(false);
  let page = $state(1);
  let barAction = $state<string | null>(null);
  let hidesNavBar = $state(false);
  let hidesTabBar = $state(true);
  let hidesBackButton = $state(false);
  let colorsNavBar = $state(false);
  let slide = $state<string | number>("first");
  let soakStatus = $state("Not soaked");
  const diagnostics = nativeModule("diagnostics");

  const cards = [
    { value: "first", title: "First", color: "indigo" },
    { value: "second", title: "Second", color: "teal" },
    { value: "third", title: "Third", color: "orange" },
  ] as const;

  const swatches = [
    "red",
    "orange",
    "yellow",
    "green",
    "mint",
    "teal",
    "blue",
    "indigo",
    "purple",
    "pink",
  ] as const;

  async function loadStars(signal?: AbortSignal) {
    fetchError = null;
    try {
      const response = await fetch(
        "https://api.github.com/repos/sveltejs/svelte",
        { signal },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const repo: unknown = await response.json();
      if (
        typeof repo === "object" &&
        repo != null &&
        "stargazers_count" in repo
      ) {
        stars = Number(repo.stargazers_count);
      }
    } catch (error) {
      if (signal?.aborted === true) return;
      fetchError = error instanceof Error ? error.message : String(error);
    }
  }

  async function soak(rounds: number) {
    const wait = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms));
    const pushAndPop = async (count: number) => {
      for (let round = 0; round < count; round++) {
        showsSearch = true;
        await wait(600);
        showsSearch = false;
        await wait(600);
      }
    };
    const churn = () => {
      const garbage: Array<Array<number>> = [];
      for (let index = 0; index < 50; index++)
        garbage.push(new Array(10_000).fill(index));
      return garbage.length;
    };
    const sample = async (target = Infinity) => {
      let memory = Infinity;
      for (let pass = 0; pass < 20; pass++) {
        churn();
        __nativeGC();
        await wait(250);
        if (pass < 5) continue;
        memory = Math.min(memory, await diagnostics.memory());
        if (pass >= 9 && stats.live <= target) break;
      }
      return { nodes: __nativeStats().nodes, live: stats.live, memory };
    };
    const round = async (index: number) => {
      soakStatus = `Soaking: pushing and popping, round ${index} of 3`;
      await pushAndPop(rounds);
    };
    const measure = (index: number, target?: number) => {
      soakStatus = `Soaking: measuring memory after round ${index}`;
      return sample(target);
    };
    try {
      await round(1);
      const before = await measure(1);
      await round(2);
      const middle = await measure(2, before.live);
      await round(3);
      const after = await measure(3, before.live);
      soakStatus = [
        `Soaked twice, ${rounds} times each:`,
        `native ${before.nodes} → ${after.nodes},`,
        `js ${before.live} → ${after.live},`,
        `${before.memory.toFixed(1)} → ${middle.memory.toFixed(1)} → ${after.memory.toFixed(1)} MB`,
      ].join(" ");
    } catch (error) {
      soakStatus = `The soak stopped: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async function refresh() {
    await Promise.all([
      loadStars(),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
    refreshes++;
  }

  $effect(() => onBackground(() => returns++));

  $effect(() => {
    const interval = setInterval(() => seconds++, 1000);
    return () => clearInterval(interval);
  });
</script>

<sn-stack
  onpop={() => {
    showsToolbars = false;
    showsSearch = false;
    showsScrollIntoView = false;
    longList = null;
  }}
>
  <sn-screen title="Playground">
    <sn-list onrefresh={refresh}>
      <div class="flex flex-col items-start gap-2 w-full">
        <p font="headline">Counter</p>
        <div class="flex items-center gap-4 w-fit">
          <button onclick={() => withAnimation(() => count--, "bouncy")}>
            <sn-icon
              name="sf:minus.circle.fill"
              label="Decrease"
              font="title"
            />
          </button>
          <p size={34} design="rounded" weight="heavy">{count}</p>
          <button onclick={() => withAnimation(() => count++, "bouncy")}>
            <sn-icon name="sf:plus.circle.fill" label="Increase" font="title" />
          </button>
        </div>
        <progress
          class="w-full"
          value={Math.min(Math.max(count, 0), 10)}
          max={10}
        />
        <p font="caption" color="secondary">Running for {seconds}s</p>
        {#if returns > 0}
          <p font="caption" color="secondary">
            {returns === 1
              ? "Welcome back. You've come back once."
              : `Welcome back. You've come back ${returns} times.`}
          </p>
        {/if}
      </div>

      <div class="flex flex-col items-start gap-2 w-full">
        <input
          class="w-full"
          placeholder="Your name"
          debounce={150}
          bind:value={() => name, (value) => (name = value.slice(0, 12))}
          bind:focused={editingName}
        />
        {#if editingName}
          <button variant="borderless" onclick={() => (editingName = false)}>
            Done editing
          </button>
        {/if}
        {#if name.trim() !== ""}
          <p color="accent">Hello, {name.trim()}!</p>
        {/if}
        {#if env.keyboardHeight > 0}
          <p font="caption" color="secondary">
            Keyboard: {Math.round(env.keyboardHeight)} pt
          </p>
        {/if}
      </div>

      <div
        class="flex items-center gap-3 w-full"
        {@attach () => {
          const controller = new AbortController();
          untrack(() => loadStars(controller.signal));
          return () => controller.abort();
        }}
      >
        <div class="relative size-12">
          <img
            src="https://github.com/sveltejs.png"
            alt="Svelte project avatar"
            width={48}
            height={48}
            radius={10}
          />
          <sn-icon
            class="absolute right-0 bottom-0"
            name="sf:checkmark.seal.fill"
            label="Verified"
            color="accent"
            background="white"
            radius={8}
          />
        </div>
        <div class="flex flex-col items-start gap-0.5 w-fit">
          <p font="headline" selectable>sveltejs/svelte</p>
          {#if fetchError != null}
            <p font="caption" color="red" lines={2}>{fetchError}</p>
          {:else if stars == null}
            <p font="caption" color="secondary">Loading stars…</p>
          {:else}
            <p font="caption" color="secondary">
              {stars.toLocaleString()} stars on GitHub
            </p>
          {/if}
          <p testid="refreshes" font="caption2" color="secondary">
            {refreshes === 0
              ? "Pull down to refresh"
              : refreshes === 1
                ? "Refreshed once"
                : `Refreshed ${refreshes} times`}
          </p>
        </div>
        <div class="flex-1"></div>
        <button variant="borderless" onclick={() => loadStars()}>
          <sn-icon name="sf:arrow.clockwise" label="Refresh" />
        </button>
      </div>

      <button variant="automatic" onclick={() => (showSheet = true)}>
        Show a sheet
      </button>

      <details bind:open={showsLayouts}>
        <summary>Layouts</summary>
        <div
          class="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 p-1"
        >
          {#each swatches as color, index (color)}
            <div
              class="flex flex-col items-center justify-center gap-0.5"
              width={44}
              height={44}
              background={color}
              radius={10}
            >
              <p font="caption" weight="bold" color="white">{index + 1}</p>
            </div>
          {/each}
        </div>
        <div
          class="grid grid-cols-[auto_auto] justify-items-start gap-x-6 gap-y-1.5"
        >
          <p weight="semibold">Eager</p>
          <p weight="semibold">Lazy</p>
          <p design="monospaced">column</p>
          <p design="monospaced">div lazy</p>
        </div>
        <div class="flex items-center gap-2 w-fit" testid="shapes">
          <div
            class="size-10 rounded-[10px]"
            background={{
              linear: ["#ff3e00", "orange"],
              start: "topLeading",
              end: "bottomTrailing",
            }}
          ></div>
          <svg width="40" height="40" viewBox="0 0 40 40">
            <circle
              cx="20"
              cy="20"
              r="18.5"
              fill="mint"
              stroke="teal"
              stroke-width="3"
              stroke-dasharray="5 3"
            />
          </svg>
          <div
            class="h-6 w-10 rounded-full border border-gray-400/50"
            background="regularMaterial"
          ></div>
          <div
            class="size-10 rounded-tl-[20px] rounded-br-[20px]"
            background="hsl(260 80% 60%)"
          ></div>
          <svg width="40" height="40" viewBox="0 0 24 24">
            <path
              d="M12 21C5 16 2 12.5 2 8.5 2 5.4 4.4 3 7.5 3c1.8 0 3.5.9 4.5 2.3C13 3.9 14.7 3 16.5 3 19.6 3 22 5.4 22 8.5 22 12.5 19 16 12 21z"
              fill="rgb(255 45 85)"
            />
          </svg>
          <div
            class="size-10"
            clipshape={{
              d: "M12 12V2a10 10 0 1 1-10 10z",
              viewBox: "0 0 24 24",
            }}
            background={{ angular: ["blue", "purple", "blue"] }}
          ></div>
        </div>
        <div class="flex items-center gap-5 w-fit py-1.5" testid="transforms">
          <p
            background="orange"
            color="white"
            padding={{ horizontal: 10, vertical: 4 }}
            radius={6}
            rotation={-8}
          >
            Tilted
          </p>
          <p
            background="teal"
            color="white"
            padding={{ horizontal: 10, vertical: 4 }}
            radius={6}
            scale={1.2}
          >
            Scaled
          </p>
          <p
            background="indigo"
            color="white"
            padding={{ horizontal: 10, vertical: 4 }}
            radius={6}
            offset={{ y: -6 }}
          >
            Raised
          </p>
        </div>
        <div
          class="aspect-4/1 w-full rounded-lg"
          background={{
            linear: ["mint", "teal"],
            start: "leading",
            end: "trailing",
          }}
          onresize={({ detail: size }) => (ratioSize = size)}
        ></div>
        <p font="caption" color="secondary" testid="ratio">
          {Math.round(ratioSize.width)} × {Math.round(ratioSize.height)} pt at 4:1
        </p>
        <div class="flex items-center gap-3.5 w-fit py-1.5">
          <p
            background="white"
            color="black"
            padding={{ horizontal: 10, vertical: 6 }}
            clipshape="capsule"
            shadow={{ radius: 6, y: 3 }}
          >
            Shadow
          </p>
          <p
            padding={{ horizontal: 10, vertical: 6 }}
            border={{ color: "blue", width: 2 }}
          >
            Bordered
          </p>
          <div class="size-6 rounded-full" background="pink" blur={3}></div>
          <div
            class="size-8 mask-radial-from-40% mask-radial-to-70%"
            background={{
              linear: ["red", "purple"],
              start: "top",
              end: "bottom",
            }}
          ></div>
        </div>
        <div class="flex items-center gap-3 w-full">
          <label class="flex-1">
            <input
              type="checkbox"
              checked={badgeHidden}
              onchange={(event) => (badgeHidden = event.currentTarget.checked)}
            />Hide the badge
          </label>
          <p
            testid="badge"
            hidden={badgeHidden}
            background="red"
            color="white"
            padding={{ horizontal: 8, vertical: 2 }}
            clipshape="capsule"
          >
            Badge
          </p>
        </div>
        <button disabled testid="disabled-button">Disabled</button>
        <div
          class="overflow-y-auto"
          height={110}
          testid="inset-scroll"
          background="#8E8E9314"
          radius={10}
        >
          <div class="flex flex-col items-start gap-2 w-full p-2.5">
            {#each [1, 2, 3, 4, 5, 6] as row (row)}
              <p>Row {row}</p>
            {/each}
          </div>
          <sn-bar edge="bottom">
            <p
              testid="inset-footer"
              maxwidth="infinity"
              padding={6}
              background="thinMaterial"
            >
              Pinned below the rows
            </p>
          </sn-bar>
        </div>
        <div
          class="overflow-x-auto"
          snap="view"
          indicators={false}
          onscroll={({ detail: scroll }) =>
            (carouselOffset = Math.round(scroll.x))}
          onresize={({ detail: size }) =>
            (carouselWidth = Math.round(size.width))}
        >
          <div class="flex items-center gap-3 w-fit">
            {#each swatches as color, index (color)}
              <div
                class="flex flex-col items-center justify-center gap-0.5"
                width={140}
                height={72}
                background={color}
                radius={12}
              >
                <p weight="bold" color="white">Card {index + 1}</p>
              </div>
            {/each}
          </div>
        </div>
        <p font="caption" color="secondary">
          Scrolled {carouselOffset} pt across a {carouselWidth} pt carousel
        </p>
        <div class="@container">
          <p lines={1} class="hidden @sm:block">
            This whole sentence shows when its container is wide.
          </p>
          <p lines={1} class="@sm:hidden">A shorter fallback</p>
        </div>
        <fieldset>
          <legend>GroupBox</legend>
          <p>Content inside a GroupBox.</p>
        </fieldset>
      </details>

      <details bind:open={showsContent}>
        <summary>Content</summary>
        <div class="flex items-center gap-4 w-fit">
          <img
            src="asset:Logo"
            fit="fit"
            width={40}
            height={40}
            alt="Svelte Native logo"
          />
          <img src="logo-mono.png" fit="fit" width={40} height={40} alt="" />
          <sn-icon
            name="sf:wifi"
            value={0.5}
            font="title"
            label="Wi-Fi at half strength"
          />
          <sn-icon
            name="sf:heart"
            variant="circle fill"
            rendering="palette"
            colors={["white", "pink"]}
            font="title"
          />
          <sn-icon
            name="sf:bell"
            effect="bounce"
            trigger={bells}
            font="title"
            label="Bell"
          />
          <sn-icon
            name="sf:waveform"
            effect="variableColor"
            font="title"
            color="accent"
          />
        </div>
        <button variant="borderless" onclick={() => bells++}>
          Ring the bell
        </button>
        <sn-label title="Inbox" icon="sf:tray.fill" />
        <a href="https://svelte.dev">Svelte docs</a>
        <sn-share
          item="https://github.com/sveltenative/sveltenative"
          subject="Svelte Native"
          title="Share this project"
        />
        <div class="flex items-center gap-3 w-fit">
          <img
            src="https://github.com/sveltenative-missing-user-0000.png"
            alt="Missing avatar"
            width={40}
            height={40}
            onerror={() => (imageFailed = true)}
          />
          {#if imageFailed}
            <p font="caption" color="secondary">
              The image didn't load, so its failure view is showing.
            </p>
          {/if}
        </div>
      </details>

      <details bind:open={showsInputs}>
        <summary>Inputs</summary>
        <div class="flex items-center gap-3 w-fit">
          <button variant="glass">Glass</button>
          <button variant="glassProminent" bordershape="capsule">
            Prominent glass
          </button>
          <button
            variant="bordered"
            bordershape="circle"
            ios:control-size="large"
            testid="favorite-shape"
          >
            <sn-icon name="sf:heart.fill" label="Heart" />
          </button>
        </div>
        <div class="flex items-center gap-3 w-fit">
          <button variant="bordered" repeat onclick={() => repeats++}>
            Hold to repeat
          </button>
          <p testid="repeats" color="secondary">Repeated {repeats} times</p>
        </div>
        <label>
          <input type="checkbox" bind:checked={isFavorite} testid="favorite" />
          <sn-label
            title="Favorite"
            icon={isFavorite ? "sf:star.fill" : "sf:star"}
          />
        </label>
        <input
          placeholder="Email"
          type="email"
          autocomplete="email"
          autocapitalize="none"
          autocorrect="off"
          enterkeyhint="next"
          bind:value={email}
          testid="email"
        />
        <input
          type="password"
          placeholder="Password"
          bind:value={password}
          testid="password"
        />
        <input
          type="number"
          placeholder="Price"
          bind:value={price}
          testid="price"
        />
        <p testid="price-value" color="secondary">
          {price == null ? "No price" : `Price: ${price}`}
        </p>
        <textarea height={60} bind:value={notes} testid="notes"></textarea>
        <textarea height={80} bind:value={journal} testid="journal"></textarea>
        <p testid="journal-count" font="caption" color="secondary">
          {journal.length} characters
        </p>
        <p font="headline">Limits</p>
        <label>
          <input
            type="checkbox"
            checked={false}
            onchange={() => {}}
            testid="locked"
          />
          Notifications (turn on in Settings)
        </label>
        <label>
          <p>Volume, capped at 80%</p>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={cappedVolume}
            oninput={(event) =>
              (cappedVolume = Math.min(event.currentTarget.valueAsNumber, 0.8))}
            testid="capped-volume"
          />
        </label>
        <p testid="capped-volume-value" color="secondary">
          Volume {Math.round(cappedVolume * 100)}%
        </p>
        <label>
          <p>{cappedGuests} guests, up to 4</p>
          <input
            type="number"
            value={cappedGuests}
            min={1}
            max={10}
            onchange={(event) =>
              (cappedGuests = Math.min(
                event.currentTarget.valueAsNumber || 1,
                4,
              ))}
            testid="capped-guests"
          />
        </label>
      </details>

      <details bind:open={showsPickers}>
        <summary>Pickers and menus</summary>
        <label>
          Toppings
          <select multiple variant="navigation" bind:value={toppings}>
            <option value="cheese">Cheese</option>
            <option value="olives">Olives</option>
            <option value="peppers">Peppers</option>
            <option value="mushrooms">Mushrooms</option>
          </select>
        </label>
        <label>
          Sides
          <select multiple variant="menu" bind:value={sides}>
            <option value="fries">Fries</option>
            <option value="salad">Salad</option>
            <option value="soup">Soup</option>
          </select>
        </label>
        <label>
          Highlight color
          <input type="color" bind:value={highlight} />
        </label>
        <div class="flex items-center gap-2 w-fit">
          <div class="size-5 rounded-full" background={highlight}></div>
          <p testid="highlight" font="caption" color="secondary">{highlight}</p>
        </div>
        <meter value={0.6} current="60%">
          <p>Storage</p>
        </meter>
        <div class="flex items-center gap-4 w-fit">
          <meter value={0.6} current="60%" variant="circular">
            <p>Storage</p>
          </meter>
          <meter value={0.25} variant="circularCapacity" tint="green">
            <p>Storage</p>
          </meter>
        </div>
        <label>Version <output>1.0.0</output></label>
        <div class="flex items-center gap-4 w-fit">
          <sn-menu
            title="Actions"
            icon="sf:ellipsis.circle"
            testid="actions-menu"
          >
            <button onclick={() => (lastAction = "Copy")}>
              <sn-icon name="sf:doc.on.doc" />
              <p>Copy</p>
            </button>
            <button onclick={() => (lastAction = "Duplicate")}>
              Duplicate
            </button>
            <label>
              <input
                type="checkbox"
                checked={isPinned}
                onchange={(event) => (isPinned = event.currentTarget.checked)}
              />
              Pin
            </label>
            <label>
              Sort by
              <select
                value={sortOrder}
                onchange={(event) => (sortOrder = event.currentTarget.value)}
              >
                <option value="name">Name</option>
                <option value="date">Date</option>
              </select>
            </label>
            <sn-menu title="Share" icon="sf:square.and.arrow.up">
              <button onclick={() => (lastAction = "Message")}>Message</button>
              <button onclick={() => (lastAction = "Mail")}>Mail</button>
            </sn-menu>
            <hr />
            <sn-section>
              <button
                role="destructive"
                onclick={() => (lastAction = "Delete")}
              >
                Delete
              </button>
            </sn-section>
          </sn-menu>
          <sn-menu
            title="Add"
            icon="sf:plus"
            onprimaryaction={() => (lastAction = "Add")}
          >
            <button onclick={() => (lastAction = "Photo")}>Photo</button>
            <button onclick={() => (lastAction = "File")}>File</button>
          </sn-menu>
        </div>
        <p testid="last-action" font="caption" color="secondary">
          {lastAction == null ? "No action yet" : `Last action: ${lastAction}`}
        </p>
        <sn-date-picker multiple bind:value={deliveryDays}>
          <p>Delivery days</p>
        </sn-date-picker>
        <p testid="delivery-days" font="caption" color="secondary">
          {deliveryDays.length}
          {deliveryDays.length === 1 ? "day" : "days"} picked
        </p>
        <sn-empty
          title="No favorites"
          icon="sf:star"
          description="Tap the star on any item to keep it here."
        >
          <button variant="bordered">Browse items</button>
        </sn-empty>
      </details>

      <details bind:open={showsPresentations}>
        <summary>Presentations</summary>
        <button onclick={() => (showsCover = true)}>
          Show a full-screen cover
        </button>
        <button onclick={() => (showsPopover = true)}>
          Show a popover
          <dialog
            bind:open={showsPopover}
            presentation="popover"
            adaptation="popover"
          >
            <p padding width={260}>
              Popovers point at the button that opened them.
            </p>
          </dialog>
        </button>
        <button onclick={() => (showsInspector = true)}>
          Show the inspector
        </button>
        <button role="destructive" onclick={() => (confirmsDeletion = true)}>
          Delete all photos
          <dialog
            bind:open={confirmsDeletion}
            role="alertdialog"
            presentation="sheet"
          >
            <h2>Delete all photos?</h2>
            <p>This can't be undone.</p>
            <button role="destructive" onclick={() => (deleted = true)}>
              Delete
            </button>
            <button role="cancel">Cancel</button>
          </dialog>
        </button>
        {#if deleted}
          <p font="caption" color="secondary">Photos deleted</p>
        {/if}
        <button onclick={() => (showsShortSheet = true)}>
          Show a short sheet
        </button>

        <dialog bind:open={showsCover} presentation="full-screen">
          <div class="flex flex-col items-center gap-4 w-fit p-4">
            <sn-icon name="sf:rectangle.inset.filled" font="largeTitle" />
            <p font="title2" weight="semibold">A full-screen cover</p>
            <p color="secondary" alignment="center">
              It covers the whole screen and doesn't close with a swipe.
            </p>
            <button variant="prominent" onclick={() => (showsCover = false)}>
              Close
            </button>
          </div>
        </dialog>
        <dialog
          bind:open={showsShortSheet}
          detents={[{ fraction: 0.25 }, "medium"]}
          dragindicator="visible"
          backgroundinteraction={{ fraction: 0.25 }}
        >
          <p padding color="secondary">
            Drag the handle to resize this sheet. You can still use the list
            behind it.
          </p>
        </dialog>
      </details>

      <details bind:open={showsNavigation}>
        <summary>Navigation</summary>
        <button onclick={() => (showsToolbars = true)}>
          Open a screen with toolbars
        </button>
        <button onclick={() => (showsMail = true)}>Open a split view</button>
        <button onclick={() => (showsSearch = true)}>
          Open a search screen
        </button>
        <button onclick={() => soak(30)}>Push and pop a screen 30 times</button>
        <p testid="soak" font="caption" color="secondary">{soakStatus}</p>
        <button onclick={() => (longList = "sn-list")}>
          Open 10,000 rows in a list
        </button>
        <button onclick={() => (longList = "div")}>
          Open 10,000 rows in a scrolling div
        </button>
        <button onclick={() => (showsScrollIntoView = true)}>
          Open a list that scrolls to new rows
        </button>
        <dialog bind:open={showsMail} presentation="full-screen">
          <Mail onclose={() => (showsMail = false)} />
        </dialog>
        <p font="caption" color="secondary">Swipe between pages</p>
        <sn-tabs
          bind:selection={slide}
          variant="page"
          indexdisplay="visible"
          height={140}
          testid="carousel"
        >
          {#each cards as card (card.value)}
            <sn-tab title={card.title} value={card.value}>
              <div
                class="flex flex-col items-center justify-center size-full"
                background={card.color}
                radius={16}
              >
                <p font="title2" weight="semibold" color="white">
                  {card.title}
                </p>
              </div>
            </sn-tab>
          {/each}
        </sn-tabs>
      </details>

      <details bind:open={showsAccessibility}>
        <summary>Accessibility</summary>
        <div
          class="flex items-center gap-1 w-fit"
          testid="rating"
          role="slider"
          aria-label="Rating"
          aria-valuenow={rating}
          aria-valuemin={0}
          aria-valuemax={5}
          aria-valuetext="{rating} of 5 stars"
          aria-description="Swipe up or down to change the rating"
          onkeydown={(event) =>
            (rating = Math.min(
              5,
              Math.max(
                0,
                rating + ({ ArrowUp: 1, ArrowDown: -1 }[event.key] ?? 0),
              ),
            ))}
        >
          {#each [1, 2, 3, 4, 5] as star (star)}
            <button
              variant="plain"
              onclick={() => (rating = star)}
              testid="star-{star}"
            >
              <sn-icon
                name={star <= rating ? "sf:star.fill" : "sf:star"}
                color="yellow"
              />
            </button>
          {/each}
          <sn-actions>
            <button onclick={() => (rating = 0)}>Clear rating</button>
            <button onclick={() => (rating = 5)}>Rate 5 stars</button>
          </sn-actions>
        </div>
        <button onclick={() => announce(`Rated ${rating} of 5 stars`)}>
          Announce the rating
        </button>
        <div
          class="flex flex-col items-start gap-1.5 w-fit"
          testid="grouped"
          aria-label="Grouped controls"
        >
          <p font="headline" role="heading" aria-level={2}>Grouped controls</p>
          <div class="flex items-center gap-3 w-fit">
            <button variant="bordered" testid="grouped-first">First</button>
            <button variant="bordered" testid="grouped-second">Second</button>
          </div>
        </div>
      </details>

      <details bind:open={showsEnvironment}>
        <summary>Environment</summary>
        <div
          class="flex flex-col items-center gap-0.5 w-full p-4"
          colorscheme="dark"
          background="secondarySystemBackground"
          radius={12}
          testid="dark-card"
        >
          <p color="primary">This card always uses dark mode</p>
        </div>
        <div class="flex items-center gap-4 w-fit">
          <p testid="regular-text">Regular text</p>
          <p ios:dynamic-type-size="accessibility2" testid="large-text">
            Large text
          </p>
        </div>
        <ios:glass-effect spacing={24}>
          <div class="flex items-center gap-6 w-fit p-2">
            <sn-icon
              name="sf:scribble.variable"
              font="title"
              width={64}
              height={64}
              ios:glass-effect
            />
            <sn-icon
              name="sf:eraser.fill"
              testid="glass-eraser"
              font="title"
              width={64}
              height={64}
              ios:glass-effect={{ tint: "blue", interactive: true }}
            />
            <sn-icon
              name="sf:paintbrush.fill"
              font="title"
              width={64}
              height={64}
              ios:glass-effect={{ variant: "clear", shape: 16 }}
            />
          </div>
        </ios:glass-effect>
        <button
          ios:sensory-feedback="success"
          ios:feedback-trigger={haptics}
          onclick={() => haptics++}
        >
          Tap for a success haptic
        </button>
      </details>

      <details bind:open={showsGestures}>
        <summary>Gestures</summary>
        <div
          class="flex flex-col items-center justify-center gap-0.5 w-full"
          testid="gesture-card"
          height={120}
          ios:content-shape="rectangle"
          ios:tap-count={2}
          onclick={(event) =>
            (lastGesture = `double tap at ${Math.round(event.offsetX)}, ${Math.round(event.offsetY)}`)}
          {@attach longpress(() => (lastGesture = "long press"))}
          onpointerdown={(event) => {
            dragStart = { x: event.clientX, y: event.clientY };
            isPinching = false;
          }}
          onpointermove={(event) => {
            if (dragStart != null && !isPinching)
              cardOffset = {
                x: event.clientX - dragStart.x,
                y: event.clientY - dragStart.y,
              };
          }}
          onpointerup={() => {
            dragStart = null;
            if (Math.hypot(cardOffset.x, cardOffset.y) < 10) return;
            lastGesture = `drag by ${Math.round(cardOffset.x)}, ${Math.round(cardOffset.y)}`;
            withAnimation(() => (cardOffset = { x: 0, y: 0 }), "bouncy");
          }}
          onpointercancel={() => {
            dragStart = null;
            cardOffset = { x: 0, y: 0 };
          }}
          ongesturestart={() => {
            isPinching = true;
            cardOffset = { x: 0, y: 0 };
          }}
          ongesturechange={(event) => {
            cardScale = event.scale;
            cardRotation = event.rotation;
          }}
          ongestureend={(event) => {
            cardScale = 1;
            cardRotation = 0;
            if (Math.abs(event.scale - 1) > 0.2) {
              lastGesture = `pinch to ${event.scale.toFixed(1)}×`;
            } else if (Math.abs(event.rotation) > 10) {
              lastGesture = `rotation by ${Math.round(event.rotation)}°`;
            }
          }}
        >
          <div
            class="flex flex-col items-center justify-center gap-0.5 w-full flex-1"
            background="indigo"
            radius={16}
            offset={cardOffset}
            scale={cardScale}
            rotation={cardRotation}
          >
            <p color="white" weight="semibold" alignment="center" padding>
              Double tap, long press, drag, pinch, or rotate this card
            </p>
          </div>
        </div>
        <p font="caption" color="secondary" testid="last-gesture">
          Last gesture: {lastGesture}
        </p>
      </details>

      <details bind:open={showsLifecycle}>
        <summary>Lifecycle</summary>
        <label>
          <input
            type="checkbox"
            checked={showsTicker}
            onchange={(event) => (showsTicker = event.currentTarget.checked)}
          />Show the ticker
        </label>
        {#if showsTicker}
          <p
            testid="ticker"
            {@attach () => {
              const controller = new AbortController();
              untrack(() => tick(controller.signal));
              return () => controller.abort();
            }}
          >
            Ticked {ticks} times in run {tickerRuns}
          </p>
        {/if}
        <p font="caption" color="secondary" testid="ticker-status">
          {tickerStatus}
        </p>
      </details>

      <details bind:open={showsNative}>
        <summary>Native</summary>
        <mapview
          testid="map"
          latitude={place.latitude}
          longitude={place.longitude}
          span={0.05}
          height={200}
          radius={12}
          onregionchange={({ detail: center }) =>
            (mapCenter = `${center.latitude.toFixed(2)}, ${center.longitude.toFixed(2)}`)}
        >
          <mapmarker
            title={place.name}
            latitude={place.latitude}
            longitude={place.longitude}
            tint={theme.colorBrand600}
          />
        </mapview>
        <p font="caption" color="secondary" testid="map-center">
          Map center: {mapCenter}
        </p>
        <button
          onclick={() =>
            (place = { latitude: 35.6764, longitude: 139.65, name: "Tokyo" })}
        >
          Go to Tokyo
        </button>
        <button onclick={takePhoto}>Take photo</button>
        {#if cameraStatus !== ""}
          <p font="caption" color="secondary" testid="camera-status">
            {cameraStatus}
          </p>
        {/if}
        {#if photo != null}
          <img src={photo} alt="Picked photo" height={120} />
        {/if}
        <button onclick={saveNote}>Save a note</button>
        {#if savedNote !== ""}
          <p font="caption" color="secondary" testid="saved-note">
            {savedNote}
          </p>
        {/if}
      </details>
    </sn-list>

    <sn-inspector
      bind:presented={showsInspector}
      detents={["medium", "large"]}
      dragindicator="visible"
    >
      <div class="flex flex-col items-center gap-3 w-fit p-4">
        <p font="headline">Inspector</p>
        <p color="secondary">
          On iPad, this opens as a column beside the content.
        </p>
        <button onclick={() => (showsInspector = false)}>
          Hide the inspector
        </button>
      </div>
    </sn-inspector>
    <dialog detents={["medium", "large"]} bind:open={showSheet}>
      <div class="flex flex-col items-center gap-4 w-fit p-4">
        <sn-icon name="sf:sparkles" font="largeTitle" color="accent" />
        <p font="title2" weight="semibold">Hello from a sheet</p>
        <p color="secondary">
          The counter is at <span weight="bold" color="primary">{count}</span>.
        </p>
        <p
          font="footnote"
          color="secondary"
          markdown="Rendered by **[Svelte](https://svelte.dev)** as native **SwiftUI**."
        />
        <button onclick={() => (celebrating = !celebrating)}>
          {celebrating ? "Calm down" : "Celebrate"}
        </button>
        {#if celebrating}
          <sn-icon
            name="sf:party.popper.fill"
            label="Party popper"
            font="largeTitle"
            color="orange"
            transition={["scale", "opacity"]}
            animation="bouncy"
          />
        {/if}
        <button variant="prominent" onclick={() => (showSheet = false)}>
          Done
        </button>
      </div>
    </dialog>
  </sn-screen>

  {#if showsToolbars}
    <sn-screen
      title="Toolbars"
      subtitle="Items in every placement"
      titledisplaymode="inline"
      navbarvisibility={hidesNavBar ? "hidden" : "automatic"}
      tabbarvisibility={hidesTabBar ? "hidden" : "automatic"}
      backbuttonhidden={hidesBackButton}
      navbarbackground={colorsNavBar ? "mint" : undefined}
    >
      <sn-list>
        <p color="secondary">
          Toolbar items sit in the navigation bar, the bottom bar, and the More
          menu.
        </p>
        <label>
          <input type="checkbox" bind:checked={hidesNavBar} />Hide the
          navigation bar
        </label>
        <label>
          <input type="checkbox" bind:checked={hidesTabBar} />Hide the tab bar
        </label>
        <label>
          <input type="checkbox" bind:checked={hidesBackButton} />Hide the back
          button
        </label>
        <label>
          <input type="checkbox" bind:checked={colorsNavBar} />Color the
          navigation bar
        </label>
        <p testid="bar-action" font="caption" color="secondary">
          {barAction == null ? "No action yet" : `Last action: ${barAction}`}
        </p>
      </sn-list>
      <sn-toolbar placement="primaryAction">
        <sn-menu title="Edit" icon="sf:pencil.circle" testid="toolbar-menu">
          <button onclick={() => (barAction = "Duplicate")}>Duplicate</button>
          <button onclick={() => (barAction = "Rename")}>Rename</button>
        </sn-menu>
      </sn-toolbar>
      <sn-toolbar placement="secondaryAction">
        <button onclick={() => (barAction = "Pin")}>Pin</button>
        <button onclick={() => (barAction = "Share")}>Share</button>
      </sn-toolbar>
      <sn-toolbar placement="bottom">
        <button onclick={() => (page = Math.max(page - 1, 1))}>
          <sn-icon name="sf:chevron.backward" label="Previous page" />
        </button>
      </sn-toolbar>
      <sn-toolbar-spacer placement="bottom" />
      <sn-toolbar placement="bottom">
        <p testid="page">Page {page} of 3</p>
      </sn-toolbar>
      <sn-toolbar-spacer placement="bottom" />
      <sn-toolbar placement="bottom">
        <button onclick={() => (page = Math.min(page + 1, 3))}>
          <sn-icon name="sf:chevron.forward" label="Next page" />
        </button>
      </sn-toolbar>
    </sn-screen>
  {/if}

  {#if showsSearch}
    <Produce />
  {/if}

  {#if longList != null}
    <LongList kind={longList} />
  {/if}

  {#if showsScrollIntoView}
    <ScrollIntoView />
  {/if}
</sn-stack>
