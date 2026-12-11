<script lang="ts">
  const text = "a\tbb\tccc\td";
</script>

<pre class="default">{text}</pre>
<pre class="four">{text}</pre>
<pre class="zero">{text}</pre>
<pre class="length">{text}</pre>
<pre class="calc">{text}</pre>
<div class="wrap">{text} {text}</div>
<pre class="inherit"><span>{text}</span></pre>
<pre class="spaced">{text}</pre>

<style>
  pre,
  div {
    margin: 0;
    font-size: 10px;
  }

  .four {
    tab-size: 4;
  }

  .zero {
    tab-size: 0;
  }

  .length {
    tab-size: 25px;
  }

  .calc {
    tab-size: calc(2 * 3);
  }

  .wrap {
    width: 120px;
    white-space: pre-wrap;
    tab-size: 3;
  }

  .inherit {
    tab-size: 2;
  }

  .spaced {
    tab-size: 3;
    letter-spacing: 2px;
    word-spacing: 4px;
  }
</style>
