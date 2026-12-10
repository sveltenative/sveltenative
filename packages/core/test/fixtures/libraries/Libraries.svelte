<script lang="ts">
  import { on } from "svelte/events";
  import "./lit-counter.ts";
  import "@awesome.me/webawesome/dist/styles/webawesome.css";
  import "@awesome.me/webawesome/dist/components/button/button.js";
  import "@awesome.me/webawesome/dist/components/input/input.js";
  import "@awesome.me/webawesome/dist/components/dialog/dialog.js";

  let counted = $state(0);
  let typed = $state("");
  let clicks = $state(0);
</script>

<lit-counter
  class="counter"
  oncounted={(event: CustomEvent<number>) => (counted = event.detail)}
>
  <span class="label">Lit</span>
</lit-counter>
<p class="counted">{counted}</p>
<wa-button
  class="open"
  variant="brand"
  {@attach (node: HTMLElement) => on(node, "click", () => clicks++)}
  >Open</wa-button
>
<p class="clicks">{clicks}</p>
<wa-input
  class="name"
  label="Name"
  oninput={(
    event: Event & { currentTarget: HTMLElement & { value: string } },
  ) => (typed = event.currentTarget.value)}
></wa-input>
<p class="typed">{typed}</p>
<wa-dialog class="dialog" label="Hello">
  <p class="body">Inside</p>
</wa-dialog>
