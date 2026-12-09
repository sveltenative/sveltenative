<script lang="ts">
  type IconNode = Array<[string, Record<string, string | number>]>;

  const nodes: IconNode = [
    ["circle", { cx: 12, cy: 12, r: 10 }],
    ["path", { d: "m9 12 2 2 4-4" }],
  ];

  let isActive = $state(false);
  let hasBadge = $state(false);
</script>

<button onclick={() => (isActive = !isActive)}>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class={["icon", { active: isActive }]}
  >
    {#each nodes as [tag, attributes], index (index)}
      <svelte:element this={tag} {...attributes} />
    {/each}
    {#if hasBadge}
      <circle cx="20" cy="4" r="3" fill="url(#badge)" stroke="none" />
    {/if}
    <defs>
      <linearGradient id="badge" x1="0" x2="1">
        <stop offset="0" stop-color="red" />
        <stop offset="1" stop-color="orange" />
      </linearGradient>
    </defs>
  </svg>
</button>
<button class="badge" onclick={() => (hasBadge = !hasBadge)}>badge</button>

<style>
  .icon {
    color: rgb(0, 0, 255);
  }

  .active {
    color: rgb(255, 0, 0);
  }
</style>
