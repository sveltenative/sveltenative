<script lang="ts">
  const log = $state<Array<string>>([]);

  function record(event: Event & { currentTarget: HTMLInputElement }) {
    log.push(
      `${event.currentTarget.name}:${event.type}:${event.currentTarget.value}`,
    );
  }

  function guard(node: HTMLElement) {
    node.addEventListener("touchstart", (event) => event.preventDefault());
  }
</script>

<div>
  <input name="plain" type="range" oninput={record} onchange={record} />
</div>
<div>
  <input
    name="stepped"
    type="range"
    max="10"
    step="5"
    oninput={record}
    onchange={record}
  />
</div>
<div>
  <input name="rtl" type="range" dir="rtl" oninput={record} onchange={record} />
</div>
<div>
  <input
    name="padded"
    type="range"
    style="padding: 0 10px; width: 133px"
    oninput={record}
    onchange={record}
  />
</div>
<div>
  <input name="off" type="range" disabled oninput={record} onchange={record} />
</div>
<div>
  <input
    name="guarded"
    type="range"
    {@attach guard}
    oninput={record}
    onchange={record}
  />
</div>
<p class="log">{log.join(" ")}</p>
