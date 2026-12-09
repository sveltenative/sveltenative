<script lang="ts">
  import { resolve } from "$app/paths";
  import "#lib/app.css";

  const { children } = $props();
</script>

<nav>
  <a href={resolve("/")}>Items</a>
  <a href={resolve("/about")}>About</a>
</nav>
<main>
  {@render children()}
</main>
