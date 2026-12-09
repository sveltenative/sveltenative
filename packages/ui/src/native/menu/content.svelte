<script lang="ts">
  import type { Snippet } from "svelte";
  import { getMenu } from "./state.svelte.ts";

  const { children }: { children?: Snippet } & Record<string, unknown> =
    $props();

  const menu = getMenu();
</script>

<div
  hidden
  role="menu"
  data-sveltenative-menu="content"
  bind:this={menu.container}
>
  {@render children?.()}
</div>
