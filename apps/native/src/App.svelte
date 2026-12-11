<script lang="ts">
  import Device from "./device.native.ts";
  import Slider from "./Slider.svelte";

  const model = Device.model();
  let slider: ReturnType<typeof Slider>;
  let volume = $state(40);
  let battery = $state<number | null>(null);
  let isTicking = $state(false);
  let ticks = $state(0);

  $effect(() => {
    if (!isTicking) return;
    return Device.on("tick", (detail) => {
      ticks = detail.count;
    });
  });
</script>

<main>
  <h1>Native code on {model}</h1>
  <Slider bind:this={slider} bind:value={volume} label="Volume" />
  <p class="volume">Volume {volume}</p>
  <div class="actions">
    <button onclick={() => Device.haptic("medium")}>Tap</button>
    <button
      onclick={async () => {
        battery = await Device.battery();
      }}>Battery</button
    >
    <button onclick={() => (isTicking = !isTicking)}
      >{isTicking ? "Stop" : "Tick"}</button
    >
    <button onclick={() => slider.reset()}>Reset</button>
  </div>
  <p class="battery">
    Battery {battery == null ? "unknown" : `${Math.round(battery * 100)}%`}
  </p>
  <p class="ticks">Ticks {ticks}</p>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 48px 24px;
    font-family: system-ui, sans-serif;
  }

  h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
  }

  p {
    margin: 0;
    font-size: 16px;
  }

  .actions {
    display: flex;
    gap: 12px;
  }

  button {
    padding: 10px 16px;
    border: none;
    border-radius: 12px;
    background: oklch(0.6 0.2 260);
    color: white;
    font-size: 16px;

    &:active {
      background: oklch(0.5 0.2 260);
    }
  }
</style>
