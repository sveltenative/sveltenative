<div class="rl box">
  ab cd <span class="pad">ef</span> gh
  <div class="inner">ij kl mn</div>
  <p class="spaced">op</p>
</div>
<div class="lr box">ab <b>cd</b> ef gh ij</div>
<div class="sideways-rl box">ab cd ef</div>
<div class="sideways-lr box">ab cd ef</div>
<p class="rl orthogonal">p q</p>
<div class="rl fixed">
  <div class="horizontal">ab cd ef gh</div>
  <span class="block">xy</span>
</div>
<div class="rl tall">
  <div class="half">a</div>
  <div class="auto">bc de</div>
</div>

<style>
  .rl {
    writing-mode: vertical-rl;
  }
  .lr {
    writing-mode: vertical-lr;
  }
  .sideways-rl {
    writing-mode: sideways-rl;
  }
  .sideways-lr {
    writing-mode: sideways-lr;
  }
  .box {
    height: 100px;
    border: 1px solid;
    border-right-width: 3px;
    padding: 2px 3px 4px 5px;
    margin: 4px 6px 8px 10px;
  }
  .pad {
    padding: 1px 2px 3px 4px;
    border-top: 2px solid;
  }
  .inner {
    margin: 2px 5px;
    padding-top: 3px;
  }
  .spaced {
    margin: 6px 7px;
  }
  .orthogonal {
    margin: 10px 20px;
  }
  .fixed {
    width: 120px;
    height: 80px;
  }
  .horizontal {
    writing-mode: horizontal-tb;
    margin: 3px;
  }
  .block {
    display: inline-block;
    padding: 2px;
  }
  .tall {
    height: 60px;
    width: 90px;
  }
  .half {
    width: 50%;
    height: 50%;
  }
</style>
