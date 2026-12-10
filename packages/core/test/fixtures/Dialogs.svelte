<script lang="ts">
  let closes = $state(0);
  let outsideTaps = $state(0);
</script>

<button
  class="opener"
  onclick={() => document.querySelector("dialog")?.showModal()}>Open</button
>
<button class="outside" onclick={() => outsideTaps++}>Outside</button>
<p class="closes">{closes}</p>
<p class="outside-taps">{outsideTaps}</p>
<dialog onclose={() => closes++}>
  <input class="field" autofocus />
  <button
    class="close"
    onclick={(event) => event.currentTarget.closest("dialog")?.close("done")}
    >Close</button
  >
</dialog>
<button class="menu-button" popovertarget="menu">Menu</button>
<div id="menu" popover>
  <button class="item">Item</button>
</div>
