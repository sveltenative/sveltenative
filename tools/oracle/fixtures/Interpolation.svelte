<div class="enter">enter</div>
<div class="appear" data-seek>appear</div>

<style>
  div {
    width: 120px;
    height: 20px;
  }

  .enter {
    transition:
      opacity 1s linear,
      transform 1s linear;
  }

  @starting-style {
    .enter {
      opacity: 0;
      transform: translateX(50px);
    }
  }

  .appear {
    display: none;
    transition:
      opacity 1s linear,
      display 1s allow-discrete;
  }

  .appear:global(.on) {
    display: block;
  }

  @starting-style {
    .appear:global(.on) {
      opacity: 0.4;
    }
  }
</style>
