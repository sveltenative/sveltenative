<script lang="ts">
  let clicks = $state(0);
</script>

<p class="plain">alpha beta gamma</p>
<p class="painted">red text</p>
<p class="none">no touch</p>
<p class="menu" oncontextmenu={(event) => event.preventDefault()}>own menu</p>
<div class="scroller"><p>hidden words here</p></div>
<button class="counter" onclick={() => clicks++}>clicks {clicks}</button>
<input value="field" />

<style>
  p,
  button {
    margin: 0;
    font-size: 10px;
    line-height: 10px;
  }

  .painted::selection {
    background-color: rgb(255, 0, 0);
  }

  .none {
    user-select: none;
  }

  .scroller {
    height: 10px;
    overflow: hidden;
  }

  .scroller p {
    margin-top: 5px;
  }
</style>
