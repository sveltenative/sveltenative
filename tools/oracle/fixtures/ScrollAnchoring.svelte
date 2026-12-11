<div data-scroll class="box">
  <div class="above"></div>
  {#each [0, 1, 2, 3, 4, 5, 6, 7] as item (item)}
    <p>{item}</p>
  {/each}
</div>
<div data-scroll class="box off">
  <div class="above"></div>
  {#each [0, 1, 2, 3, 4, 5, 6, 7] as item (item)}
    <p>{item}</p>
  {/each}
</div>
<div data-scroll class="box">
  <div class="wrap">
    <div class="above"></div>
    {#each [0, 1, 2, 3, 4, 5, 6, 7] as item (item)}
      <p>{item}</p>
    {/each}
  </div>
</div>
<div data-scroll class="box">
  <div class="above"></div>
  {#each [0, 1, 2, 3, 4, 5, 6, 7] as item (item)}
    <p class:skip={item < 4}>{item}</p>
  {/each}
</div>
<div data-scroll class="box">
  <div class="above"></div>
  <div class="tall"><span>text</span></div>
  {#each [0, 1, 2, 3] as item (item)}
    <p>{item}</p>
  {/each}
</div>

<style>
  .box {
    width: 120px;
    height: 100px;
    overflow: auto;
    margin-bottom: 8px;
  }

  .off {
    overflow-anchor: none;
  }

  .above {
    height: 20px;
  }

  p {
    height: 30px;
    margin: 0;
  }

  .skip {
    overflow-anchor: none;
  }

  .tall {
    height: 200px;
  }

  :global([data-grow]) .above {
    height: 70px;
  }

  :global([data-shrink]) .above {
    height: 0;
  }

  :global([data-grow]) .wrap {
    padding-top: 10px;
  }
</style>
