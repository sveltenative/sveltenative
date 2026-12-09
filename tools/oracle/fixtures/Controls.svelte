<form>
  <div><input /></div>
  <div><input class="sized" size="10" placeholder="Name" /></div>
  <div><input type="password" value="secret" /></div>
  <div><input type="search" /></div>
  <div><input type="email" /><input type="number" /></div>
  <div class="row">
    <input type="checkbox" />
    <input type="checkbox" checked />
    <input type="radio" name="r" />
    <input type="radio" name="r" checked />
    <input type="hidden" value="x" />
  </div>
  <label class="row"><input type="checkbox" class="plain" /> Plain</label>
  <div class="row">
    <input class="styled" placeholder="Styled" />
    <input type="checkbox" class="bare" />
    <button>Go</button>
  </div>
</form>
<p>
  <a href="/x">link</a> <u>under</u> <s>struck</s>
  <span class="decorated">decorated <b>nested</b></span>
</p>
<div class="scheme row"><input /><input type="checkbox" /></div>

<style>
  .row {
    display: flex;
    align-items: center;
  }

  .styled {
    width: 200px;
    padding: 8px 12px;
    border: 1px solid oklch(0.8 0 0);
    border-radius: 8px;
    font-size: 16px;
  }

  .bare {
    appearance: none;
    width: 20px;
    height: 20px;
    border: 2px solid oklch(0.5 0 0);
  }

  .decorated {
    text-decoration: underline dotted oklch(0.6 0.2 30);
  }

  .scheme {
    color-scheme: dark;
    background: canvas;
    color: canvastext;
  }
</style>
