<div class="both">Xp Xp</div>
<div class="start cap">Xp</div>
<div class="end alphabetic">Xp</div>
<div class="both ex">Xp Xp Xp</div>
<div class="both tall">Xp</div>
<div class="both short">Xp</div>
<div class="both padded">Xp</div>
<div class="both">
  <p>Xp</p>
  <p>Xp</p>
</div>
<div class="both"><p class="padded">Xp</p></div>
<div class="start"><span class="big">Xp</span> Xp</div>
<div class="both empty"></div>
<div class="shorthand">Xp</div>
<div class="both">
  <div></div>
  <p>Xp</p>
</div>
<div class="both">
  <p>Xp</p>
  <div></div>
</div>
<div class="both inline-block">Xp <span class="ib">Xp</span></div>

<style>
  div {
    font-size: 20px;
    line-height: 30px;
    margin: 0 0 10px;
    background: silver;
  }

  p {
    margin: 0;
  }

  .both {
    text-box-trim: trim-both;
  }

  .start {
    text-box-trim: trim-start;
  }

  .end {
    text-box-trim: trim-end;
  }

  .cap {
    text-box-edge: cap;
  }

  .alphabetic {
    text-box-edge: text alphabetic;
  }

  .ex {
    text-box-edge: ex alphabetic;
    width: 50px;
  }

  .tall {
    line-height: 60px;
  }

  .short {
    line-height: 10px;
  }

  .padded {
    padding-top: 4px;
  }

  .big {
    font-size: 40px;
  }

  .empty {
    height: auto;
  }

  .shorthand {
    text-box: trim-both cap alphabetic;
  }

  .ib {
    display: inline-block;
    text-box-trim: trim-both;
  }
</style>
