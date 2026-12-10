<div class="page">
  <div class="inline-block">Inline block</div>
  <div class="size">
    <div class="tall">Tall</div>
  </div>
  <div class="flex">
    <div class="item">Flex item</div>
    <div class="item size">Sized item</div>
  </div>
  <div class="absolute">Absolute</div>
  <div class="fixed-height">
    <div class="tall">Kept</div>
  </div>
</div>

<style>
  .page {
    position: relative;
    width: 300px;
  }

  .inline-block {
    display: inline-block;
    container-type: inline-size;
    padding: 3px;
  }

  .size {
    container-type: size;
    border: 1px solid black;
  }

  .tall {
    height: 30px;
  }

  .flex {
    display: flex;
    align-items: flex-start;
  }

  .item {
    container-type: inline-size;
    padding-inline: 2px;
  }

  .absolute {
    position: absolute;
    top: 0;
    right: 0;
    container-type: size;
    min-width: 12px;
  }

  .fixed-height {
    container-type: size;
    width: 50%;
    height: 40px;
  }
</style>
