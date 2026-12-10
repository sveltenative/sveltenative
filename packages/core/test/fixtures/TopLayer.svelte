<script lang="ts">
  let outsideTaps = $state(0);
</script>

<button class="outside" onclick={() => outsideTaps++}>Outside</button>
<p class="outside-taps">{outsideTaps}</p>
<div class="scroller">
  <div class="tall">
    <dialog class="modal" closedby="any">
      <button class="inside">Inside</button>
    </dialog>
  </div>
</div>
<div class="spacer"></div>

<style>
  .scroller {
    height: 200px;
    overflow: auto;
    transform: translateX(0);
  }

  .tall {
    height: 1000px;
    padding-top: 600px;
  }

  .modal {
    width: 200px;
    height: 100px;
    padding: 0;
  }

  .spacer {
    height: 2000px;
  }
</style>
