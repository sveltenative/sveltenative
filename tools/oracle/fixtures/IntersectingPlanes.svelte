<div class="scene">
  <div class="stage">
    <div class="plane first">a</div>
    <div class="plane second">b</div>
  </div>
</div>
<div class="scene tilted">
  <div class="stage">
    <div class="plane first">c</div>
    <div class="plane third">d</div>
    <div class="plane fourth">e</div>
  </div>
</div>

<style>
  .scene {
    width: 240px;
    height: 160px;
    margin: 20px auto;
    perspective: 500px;
  }

  .stage {
    position: relative;
    width: 240px;
    height: 160px;
    transform-style: preserve-3d;
  }

  .tilted .stage {
    background: lavender;
    transform: rotateX(20deg);
  }

  .plane {
    position: absolute;
    left: 40px;
    top: 20px;
    width: 160px;
    height: 120px;
  }

  .first {
    background: crimson;
    transform: rotateY(40deg);
  }

  .second {
    background: royalblue;
    transform: rotateY(-40deg);
  }

  .third {
    background: seagreen;
    transform: rotateX(50deg);
  }

  .fourth {
    background: orange;
    transform: translateZ(-30px) rotateY(-60deg);
  }
</style>
