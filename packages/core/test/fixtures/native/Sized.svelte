<script lang="ts">
  import { dial } from "./native.ts";

  const ref = dial.ref();
  let shown = $state(true);
  let result = $state("");
</script>

<div class="row" style="display: flex; align-items: flex-start">
  {#if shown}
    <div
      class="dial"
      {@attach dial(() => ({ value: 1, label: "Sized" }), ref)}
    ></div>
  {/if}
</div>
<button
  class="reset"
  onclick={async () => {
    result = `${ref.peek()} ${await ref.reset(2)}`;
  }}>Reset</button
>
<button class="hide" onclick={() => (shown = false)}>Hide</button>
<p class="result">{result}</p>
