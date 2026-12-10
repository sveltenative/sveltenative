<script lang="ts">
  let isShown = $state(true);
  let id = $state(1);
  let loads = $state(0);
</script>

{#if isShown}
  <iframe
    class="remote"
    title="Widget"
    src="https://frames.example/widget?id={id}"
    sandbox="allow-scripts allow-same-origin"
    allow="fullscreen"
    referrerpolicy="no-referrer"
    onload={() => {
      loads += 1;
    }}
  ></iframe>
{/if}
<iframe class="local" title="Local" srcdoc="<p>hi</p>"></iframe>
<p class="loads">{loads}</p>
<button
  class="next"
  onclick={() => {
    id += 1;
  }}>next</button
>
<button
  class="hide"
  onclick={() => {
    isShown = false;
  }}>hide</button
>
<div class="spacer"></div>
<iframe
  class="lazy"
  title="Lazy"
  loading="lazy"
  src="https://frames.example/lazy"
></iframe>

<style>
  .spacer {
    height: 9000px;
  }
</style>
