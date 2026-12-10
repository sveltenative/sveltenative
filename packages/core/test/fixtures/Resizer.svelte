<script lang="ts">
  import { RESIZER_CASES } from "./resizer-cases.ts";
</script>

{#each RESIZER_CASES as item (item.name)}
  <textarea dir={item.dir} style="position: absolute; {item.style}"></textarea>
{/each}
