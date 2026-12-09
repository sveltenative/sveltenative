<script lang="ts">
  let items = $state(["One", "Two", "Three"]);
  let label = $state("First");
  let isOpen = $state(false);
  let isLarge = $state(false);
</script>

<ol class="list">
  {#each items as item (item)}
    <li>{item}</li>
  {/each}
</ol>
<button
  class="add"
  onclick={() => {
    items = ["Zero", ...items];
  }}>Add</button
>
<button
  class="remove"
  onclick={() => {
    items = items.slice(1);
  }}>Remove</button
>
<p class="label" data-label={label}>Body</p>
<button
  class="rename"
  onclick={() => {
    label = "Second";
  }}>Rename</button
>
<p class="wide">Wide</p>
<details open={isOpen}>
  <summary>More</summary>
  <p class="secret">Secret</p>
</details>
<button
  class="toggle"
  onclick={() => {
    isOpen = !isOpen;
  }}>Toggle</button
>
<p class="tw" class:large={isLarge}>Tailwind</p>
<button
  class="grow"
  onclick={() => {
    isLarge = true;
  }}>Grow</button
>

<style>
  @property --tw-content {
    syntax: "*";
    inherits: false;
    initial-value: "";
  }

  .label::before {
    content: attr(data-label) ": ";
  }

  .wide::before {
    content: "Before";
    display: block;
    height: 40px;
  }

  .tw::after {
    content: var(--tw-content);
  }

  .large::after {
    --tw-content: "!";
  }
</style>
