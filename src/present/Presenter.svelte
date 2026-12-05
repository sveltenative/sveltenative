<script lang="ts">
  import type {
    AnimationOptions,
    ShapeStyle,
    Transition,
  } from "@sveltenative/core/elements";
  import { platform } from "@sveltenative/core/platform";
  import Layer from "./Layer.svelte";
  import { store } from "./state.svelte.ts";

  const {
    scrim = "rgb(0 0 0 / 0.4)",
    transition = [{ scale: 0.95 }, "opacity"],
    animation = { type: "easeOut", duration: 200 },
    label = "Close",
  }: {
    /** The color or material of the backdrop. Defaults to black at 40% opacity. */
    scrim?: ShapeStyle;
    /** How each dialog comes and goes. Defaults to growing from 95% of its size while fading in. */
    transition?: Transition;
    /** The curve of the transition and the backdrop's fade. Defaults to an ease-out curve that lasts 200 milliseconds. */
    animation?: AnimationOptions;
    /** What VoiceOver reads for the backdrop, which closes the dialog when tapped. Defaults to "Close". */
    label?: string;
  } = $props();

  $effect(() => store.host());
</script>

{#if store.stack.length > 0 || store.leaving.length > 0}
  <div style="position:absolute;inset:0">
    {#each store.stack as entry (entry.id)}
      {#if platform === "ios"}
        <div
          style="position:absolute;inset:0"
          background={scrim}
          ios:ignores-safe-area
          transition="opacity"
          {animation}
          aria-label={label}
          aria-hidden={!entry.dismissible}
          role="button"
          onclick={() => {
            if (entry.dismissible) entry.close();
          }}
        ></div>
      {:else}
        <div
          style="position:absolute;inset:0"
          background={scrim}
          transition="opacity"
          {animation}
          aria-label={label}
          aria-hidden={!entry.dismissible}
          role="button"
          onclick={() => {
            if (entry.dismissible) entry.close();
          }}
        ></div>
      {/if}
      <Layer {entry} {transition} {animation} />
    {/each}
  </div>
{/if}
