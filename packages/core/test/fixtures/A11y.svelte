<script lang="ts">
  const log = $state<Array<string>>([]);
  let count = $state(0);
  let volume = $state(4);
  let note = $state("");
  let isExpanded = $state(false);

  function record(event: Event) {
    log.push(event.type);
  }
</script>

<input class="field" aria-label="Field" bind:value={note} />
<button
  class="save"
  onpointerdown={record}
  onmousedown={record}
  onpointerup={record}
  onmouseup={record}
  onclick={(event) => {
    record(event);
    count++;
  }}>Save {count}</button
>
<input
  class="volume"
  type="range"
  min="0"
  max="10"
  aria-label="Volume"
  bind:value={volume}
  oninput={record}
  onchange={record}
/>
<button
  class="menu"
  aria-expanded={isExpanded}
  onclick={() => {
    isExpanded = !isExpanded;
  }}>Menu</button
>
<details class="more"><summary>More</summary>Hidden body</details>
<p class="log">{log.join(" ")}</p>
<p class="note">{note}</p>
<p class="volume-value">{volume}</p>
