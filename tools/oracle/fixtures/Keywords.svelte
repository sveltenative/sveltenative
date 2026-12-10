<div class="row">
  <p class="min">min content width</p>
  <p class="max">max content</p>
  <p class="fit">fit content wraps when narrow</p>
  <p class="basis">basis</p>
</div>
<p class="spaces">break spaces</p>
<p class="oblique">Oblique</p>
<p class="slanted">Slanted</p>
<div class="flex unsafe"><span>a</span></div>
<div class="flex sides"><span>b</span></div>
<div class="grid legacy"><span>c</span></div>
<div class="grid last"><span>d</span></div>
<img width="40" height="30" alt="" />
<img class="block" width="60" height="20" alt="" />
<div class="limits"></div>
<p class="channel">Channel</p>
<div class="stops"></div>
<div class="touch-none"><span>e</span></div>
<div class="touch-pan">
  <div class="touch-pair"></div>
</div>
<div class="touch-manipulation"></div>
<div class="touch-full"></div>
<div class="resize-auto"></div>
<div class="resize-x"></div>
<div class="resize-block" dir="rtl"></div>
<div class="resize-inline"></div>
<textarea class="resize-y"></textarea>
<div class="snap-both">
  <div class="snap-center"></div>
</div>
<div class="snap-inline" dir="rtl">
  <div class="snap-logical"></div>
</div>

<style>
  .snap-both {
    scroll-snap-type: both proximity;
    scroll-padding: 1em 2px;
  }

  .snap-center {
    scroll-snap-align: center center;
    scroll-snap-stop: always;
    scroll-margin: 1em -2px 3px;
  }

  .snap-inline {
    scroll-snap-type: inline mandatory;
    scroll-padding-block: 1px 3px;
    scroll-padding-inline: 10% auto;
  }

  .snap-logical {
    scroll-snap-align: none end;
    scroll-margin-inline: 4px 2px;
    scroll-margin-block-end: 5px;
  }

  .resize-auto {
    resize: auto;
  }

  .resize-x {
    overflow: auto;
    resize: horizontal;
  }

  .resize-block {
    overflow: hidden;
    resize: block;
  }

  .resize-inline {
    resize: inline;
  }

  .resize-y {
    width: 100px;
    resize: vertical;
  }

  .touch-none {
    touch-action: none;
  }

  .touch-pan {
    touch-action: pan-x;
  }

  .touch-pair {
    touch-action: pan-y pinch-zoom;
  }

  .touch-manipulation {
    touch-action: manipulation;
  }

  .touch-full {
    touch-action: pan-x pan-y pinch-zoom;
  }

  .row {
    display: flex;
    width: 200px;
  }

  .min {
    width: min-content;
  }

  .max {
    width: max-content;
  }

  .fit {
    width: fit-content;
  }

  .basis {
    flex-basis: max-content;
  }

  .spaces {
    white-space: break-spaces;
  }

  .oblique {
    font-style: oblique;
  }

  .slanted {
    font-style: oblique 10deg;
  }

  .flex {
    display: flex;
    width: 100px;
  }

  .unsafe {
    justify-content: unsafe center;
    align-items: unsafe end;
  }

  .sides {
    justify-content: right;
  }

  .grid {
    display: grid;
    width: 100px;
  }

  .legacy {
    justify-items: legacy left;
  }

  .last {
    justify-items: right;
    align-items: last baseline;
    justify-self: left;
  }

  .block {
    display: block;
    width: 30px;
  }

  .channel {
    color: oklch(0.5 none 120);
  }

  .stops {
    height: 4px;
    background-image:
      linear-gradient(red 0%, blue), linear-gradient(red 0, blue 100%);
  }

  .limits {
    min-width: fit-content;
    max-width: max-content;
    min-height: min-content;
    max-height: fit-content;
  }
</style>
