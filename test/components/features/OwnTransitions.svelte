<script lang="ts">
  import { events } from "./transition-events.ts";

  let isShown = $state(false);

  const lifecycle = {
    onintrostart: () => events.push("introstart"),
    onintroend: () => events.push("introend"),
    onoutrostart: () => events.push("outrostart"),
    onoutroend: () => events.push("outroend"),
  };

  function grow(_node: object, { duration }: { duration: number }) {
    return {
      duration,
      css: (t: number) =>
        `opacity: ${String(t)}; transform: scale(${String(t)})`,
    };
  }

  function count(
    _node: object,
    _params: unknown,
    { direction }: { direction: string },
  ) {
    return {
      delay: 20,
      duration: 50,
      tick: (t: number) => {
        events.push(`${direction} ${t.toFixed(1)}`);
      },
    };
  }

  function later(
    _node: object,
    _params: unknown,
    { direction }: { direction: string },
  ) {
    return () => ({
      duration: 30,
      tick: (t: number) => {
        if (t === 0 || t === 1) events.push(`later ${direction} ${String(t)}`);
      },
    });
  }
</script>

<button testid="toggle" onclick={() => (isShown = !isShown)}>Toggle</button>
{#if isShown}
  <div testid="grow" transition:grow={{ duration: 100 }} {...lifecycle}>
    <p>Grow</p>
  </div>
  <div testid="count" in:count out:later>
    <p>Count</p>
  </div>
{/if}
