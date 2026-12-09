<script lang="ts">
  const log = $state<Array<string>>([]);
  let isMouseSuppressed = $state(false);

  function record(event: Event) {
    log.push(`keep:${event.type}`);
  }
</script>

<input class="field" />
<button
  class="keep"
  onpointerdown={(event) => {
    record(event);
    if (isMouseSuppressed) event.preventDefault();
  }}
  onpointerup={record}
  onmousedown={(event) => {
    record(event);
    event.preventDefault();
  }}
  onmouseup={record}
  onclick={record}>keep</button
>
<button
  class="suppress"
  onclick={() => {
    isMouseSuppressed = true;
  }}>suppress</button
>
<p class="log">{log.join(" ")}</p>
