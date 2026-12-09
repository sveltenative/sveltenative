<script lang="ts">
  const text = {
    collapse: "collapse   these \n  spaces\tand tabs",
    nowrap: "no wrap even when the line is long",
    pre: "pre  keeps\n   spaces and\nlines",
    preWrap: "pre-wrap  keeps   spaces but wraps lines here",
    preLine: "pre-line   collapses \n   but keeps\nnewlines",
    elements: "  elements  ",
    spaces: "  spaces  ",
  };
</script>

<div class="box">{text.collapse}</div>
<div class="box nowrap">{text.nowrap}</div>
<div class="box pre">{text.pre}</div>
<div class="box pre-wrap">{text.preWrap}</div>
<div class="box pre-line">{text.preLine}</div>
<div class="box">
  Across <span>{text.elements}</span>{text.spaces}<b> collapse</b>
</div>
<div class="box anywhere">supercalifragilisticexpialidocious</div>
<div class="box break-word">supercalifragilisticexpialidocious word</div>
<div class="row"><span class="anywhere">abcdefghij</span></div>
<div class="row"><span class="break-word">abcdefghij</span></div>
<div class="box break-all">break all of these words please</div>
<div class="box keep-all">keep all of these words please</div>
<div class="box">hyphen-ated-words-break-after-hyphens</div>

<style>
  .box {
    width: 100px;
    font-size: 10px;
    margin-bottom: 4px;
  }

  .nowrap {
    white-space: nowrap;
  }

  .pre {
    white-space: pre;
  }

  .pre-wrap {
    white-space: pre-wrap;
  }

  .pre-line {
    white-space: pre-line;
  }

  .anywhere {
    overflow-wrap: anywhere;
  }

  .break-word {
    overflow-wrap: break-word;
  }

  .row {
    display: flex;
    width: 30px;
    margin-bottom: 4px;
    font-size: 10px;
  }

  .break-all {
    word-break: break-all;
  }

  .keep-all {
    word-break: keep-all;
  }
</style>
