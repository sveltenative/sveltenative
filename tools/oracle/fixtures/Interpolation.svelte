<div class="enter">enter</div>
<div class="appear" data-seek>appear</div>
<div class="layers">layers</div>
<div class="stops">stops</div>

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

  .layers {
    background-image:
      linear-gradient(red, blue), linear-gradient(green, yellow);
    animation: layers 1s linear both;
  }

  .stops {
    animation: stops 1s linear both;
  }

  @keyframes layers {
    from {
      background-position:
        0 0,
        10px 10px;
      background-size:
        10px 10px,
        20px 20px;
    }

    to {
      background-position: 20px 20px;
      background-size:
        30px 30px,
        40px 40px,
        50px 50px;
    }
  }

  @keyframes stops {
    from {
      background-image: linear-gradient(red 0%, blue 100%);
    }

    to {
      background-image: linear-gradient(red 50%, blue 80%);
    }
  }
</style>
