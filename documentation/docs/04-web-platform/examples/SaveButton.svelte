<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";

  let isSaved = $state(false);
</script>

<button class={{ saved: isSaved }} onclick={() => (isSaved = !isSaved)}>
  {isSaved ? "Saved" : "Save"}
</button>

{#if isSaved}
  <p
    transition:fly={{ y: prefersReducedMotion.current ? 0 : 12, duration: 200 }}
  >
    Saved to your library
  </p>
{/if}

<style>
  button {
    transition: background-color 200ms ease;
  }

  .saved {
    background-color: #d1fae5;
  }

  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
