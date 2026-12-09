<script lang="ts">
  import { LABEL } from "./label.ts";

  let count = $state(0);
</script>

<main>
  <h1>Counter</h1>
  <p class="count">{count}</p>
  <p class="label">{LABEL}</p>
  <button onclick={() => count++}>+</button>
</main>

<style>
  h1 {
    font-size: 20px;
  }
</style>
