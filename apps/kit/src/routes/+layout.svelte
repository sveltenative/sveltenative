<script lang="ts">
  import { afterNavigate, onNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { navigating, page, updated } from "$app/state";
  import { journal } from "#lib/journal.svelte.ts";
  import "#lib/app.css";

  const { children } = $props();

  onNavigate(({ to }) => {
    journal.push(`navigating ${to?.url.pathname ?? ""}`);
  });

  afterNavigate(({ type, to }) => {
    journal.push(`${type} ${to?.url.pathname ?? ""}`);
  });
</script>

<nav>
  <a href={resolve("/")}>Items</a>
  <a href={resolve("/about")}>About</a>
  <a href={resolve("/stream")}>Stream</a>
  <a href={resolve("/long")}>Long</a>
</nav>
<main>
  {@render children()}
</main>
<footer>
  <p class="route">{page.route.id}</p>
  <p class="status">{page.status}</p>
  <p class="path">{page.url.pathname}</p>
  <p class="navigating">{navigating.to?.url.pathname ?? ""}</p>
  <p class="updated">{updated.current}</p>
  <ol class="journal">
    {#each journal.slice(-3) as entry, index (index)}
      <li>{entry}</li>
    {/each}
  </ol>
</footer>
