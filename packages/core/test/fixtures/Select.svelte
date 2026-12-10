<script lang="ts">
  let fruit = $state("pear");
  let tags = $state<Array<string>>(["b"]);
  const events: Array<string> = $state([]);

  function log(event: Event): void {
    const target = event.target as HTMLSelectElement;
    events.push(`${event.type}:${target.className}:${target.value}`);
  }
</script>

<select class="one" bind:value={fruit} oninput={log} onchange={log}>
  <option value="apple">Apple</option>
  <option value="pear">Pear</option>
  <option value="fig" disabled>Fig</option>
  <optgroup label="Citrus">
    <option value="lime">Lime</option>
  </optgroup>
  <optgroup label="Off" disabled>
    <option value="kiwi">Kiwi</option>
  </optgroup>
</select>
<select class="many" multiple bind:value={tags} oninput={log} onchange={log}>
  <option value="a">A</option>
  <option value="b">B</option>
</select>
<select class="off" disabled><option>Off</option></select>
<p class="state">{fruit}|{tags.join(",")}|{events.join(" ")}</p>
