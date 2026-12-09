<script lang="ts">
  const log = $state<Array<string>>([]);
  const moves = $state<Array<string>>([]);
  let isMouseSuppressed = $state(false);
  let at = $state("");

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
  ontouchstart={record}
  onpointerup={record}
  ontouchend={record}
  onmousedown={(event) => {
    record(event);
    event.preventDefault();
  }}
  onmouseup={record}
  onclick={(event) => {
    record(event);
    at = `${event.clientX},${event.clientY},${event.pageX}`;
  }}>keep</button
>
<button
  class="suppress"
  onclick={() => {
    isMouseSuppressed = true;
  }}>suppress</button
>
<button
  class="cancel"
  ontouchend={(event) => event.preventDefault()}
  onclick={() => log.push("cancel:click")}>cancel</button
>
<div
  class="pad"
  role="application"
  style="height: 40px"
  onpointermove={(event) =>
    moves.push(`${event.pointerType}:${event.clientX},${event.clientY}`)}
  ontouchmove={(event) =>
    moves.push(`touch:${event.touches[0]?.clientX},${event.touches.length}`)}
  ontouchend={(event) =>
    moves.push(`end:${event.touches.length},${event.changedTouches.length}`)}
></div>
<p class="log">{log.join(" ")}</p>
<p class="at">{at}</p>
<p class="moves">{moves.join(" ")}</p>
