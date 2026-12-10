<script lang="ts">
  import Button from "#lib/components/ui/button.svelte";

  function slide(element: HTMLElement): () => void {
    const animation = element.animate(
      [{ transform: "translateX(0px)" }, { transform: "translateX(120px)" }],
      {
        duration: 1500,
        iterations: Infinity,
        direction: "alternate",
        easing: "ease-in-out",
      },
    );
    return () => animation.cancel();
  }

  function block(): void {
    let now = performance.now();
    const until = now + 500;
    while (now < until) now = performance.now();
  }
</script>

<section class="busy flex flex-col gap-3 rounded-lg border border-border p-4">
  <h2 class="font-medium">Animations while busy</h2>
  <p class="text-sm text-muted-foreground">
    Transform and opacity animations run on the host's render pipeline, so they
    keep moving while JavaScript is blocked. The color animation pauses, because
    it runs on the main thread.
  </p>
  <div class="grid grid-cols-2 gap-3 text-sm">
    <div class="flex items-center gap-2">
      <div class="busy-spin size-8 rounded-md bg-primary"></div>
      Transform
    </div>
    <div class="flex items-center gap-2">
      <div class="busy-pulse size-8 rounded-full bg-primary"></div>
      Opacity
    </div>
    <div class="flex items-center gap-2">
      <div class="busy-tint size-8 rounded-md"></div>
      Color (main thread)
    </div>
  </div>
  <div class="flex flex-col gap-1 text-sm">
    <div class="h-8">
      <div
        {@attach slide}
        class="busy-slide size-8 rounded-md bg-primary"
      ></div>
    </div>
    element.animate()
  </div>
  <Button id="lab-block" onclick={block}>Block JavaScript for 500 ms</Button>
</section>

<style>
  .busy-spin {
    animation: busy-spin 1.2s linear infinite;
  }

  .busy-pulse {
    animation: busy-pulse 0.8s ease-in-out infinite alternate;
  }

  .busy-tint {
    animation: busy-tint 1s linear infinite alternate;
  }

  @keyframes busy-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes busy-pulse {
    to {
      opacity: 0.15;
    }
  }

  @keyframes busy-tint {
    from {
      background-color: #2563eb;
    }

    to {
      background-color: #f97316;
    }
  }
</style>
