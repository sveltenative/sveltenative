<script lang="ts">
  let title = $state("");
  let amount = $state<number | null>(1);
  let isDone = $state(false);
  let size = $state("m");
  let tags = $state<Array<string>>([]);
  let isGuarded = $state(false);
  let notes = $state("");
  const submitted = $state<Array<string>>([]);
  const events = $state<Array<string>>([]);
  const saved = $state(localStorage.getItem("saved") ?? "");

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    submitted.push(title);
    localStorage.setItem("saved", title);
    title = "";
  }
</script>

<form onsubmit={submit}>
  <input
    class="title"
    bind:value={title}
    oninput={() => events.push("input")}
    onchange={() => events.push("change")}
    onfocus={() => events.push("focus")}
    onblur={() => events.push("blur")}
  />
  <input class="amount" type="number" bind:value={amount} />
  <label class="done"
    ><input type="checkbox" bind:checked={isDone} /> Done</label
  >
  <label
    ><input class="s" type="radio" name="size" value="s" bind:group={size} /> S</label
  >
  <label
    ><input class="m" type="radio" name="size" value="m" bind:group={size} /> M</label
  >
  <input class="tag-a" type="checkbox" value="a" bind:group={tags} />
  <input class="tag-b" type="checkbox" value="b" bind:group={tags} />
  <input
    class="guarded"
    type="checkbox"
    bind:checked={isGuarded}
    onclick={(event) => event.preventDefault()}
  />
  <label for="notes">Notes</label>
  <textarea id="notes" bind:value={notes}></textarea>
  <button class="add">Add</button>
</form>
<p class="state">
  {title}|{amount}|{isDone}|{size}|{tags.join(",")}|{isGuarded}|{notes}
</p>
<p class="submitted">{submitted.join(",")}</p>
<p class="events">{events.join(",")}</p>
<p class="saved">{saved}</p>
<div class="scroller" style="overflow: auto; height: 100px">
  <div style="height: 400px">tall</div>
</div>
<div
  class="scheme"
  style="color-scheme: light dark; background-color: field; color: canvastext"
>
  <span class="only-light" style="color-scheme: light; color: canvastext"
    >light</span
  >
</div>
<div class="safe" style="padding-top: env(safe-area-inset-top, 7px)">safe</div>
