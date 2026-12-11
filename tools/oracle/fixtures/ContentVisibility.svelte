<div class="hidden"><div class="child">Hidden</div></div>
<div class="hidden sized"><div class="child">Sized</div></div>
<div class="hidden">
  <span class="child">Inline</span>
  <div class="shown">Shown</div>
</div>
<span class="hidden inline">Span</span>
<div class="auto"><div class="child">Near</div></div>
<div class="auto sized"><div class="child">Near sized</div></div>
<div class="spacer"></div>
<div class="auto"><div class="child">Far</div></div>
<div class="auto sized"><div class="child">Far sized</div></div>
<div class="auto remembered"><div class="child">Far remembered</div></div>
<div class="auto"><button class="focus">Button</button></div>

<style>
  .hidden,
  .auto {
    content-visibility: hidden;
    width: 120px;
    border: 2px solid rgb(0 0 255);
    padding: 3px;
    margin-bottom: 4px;
  }
  .auto {
    content-visibility: auto;
  }
  .sized {
    contain-intrinsic-size: 40px 30px;
  }
  .remembered {
    contain-intrinsic-size: auto 50px auto 25px;
  }
  .child {
    height: 20px;
    background: rgb(0 128 0);
  }
  .shown {
    visibility: visible;
  }
  .inline {
    display: inline-block;
  }
  .spacer {
    height: 3000px;
  }
</style>
