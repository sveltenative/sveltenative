<script lang="ts">
  let log = $state<Array<string>>([]);
  let isCanceled = $state(false);

  function record(event: Event) {
    log.push(event.type);
  }
</script>

<button
  onpointerdown={(event) => {
    log = [event.type];
    if (isCanceled) event.preventDefault();
  }}
  ontouchstart={record}
  onpointerup={record}
  ontouchend={record}
  onmousedown={record}
  onmouseup={record}
  onclick={record}
>
  Tap me
</button>

<label>
  <input type="checkbox" bind:checked={isCanceled} />
  Cancel <code>pointerdown</code>
</label>

<p>{log.join(" → ")}</p>
