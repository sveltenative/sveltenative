<script lang="ts">
  let rows = $state(["One", "Two"]);
  let span = $state(1);
  let isCollapsed = $state(false);
  let note = $state("Short");
</script>

<table class={{ collapsed: isCollapsed }}>
  <caption>{note}</caption>
  <tbody>
    {#each rows as row (row)}
      <tr><td>{row}</td><td class="wide">{note}</td></tr>
    {/each}
    <tr><td colspan={span}>Span</td><td>Tail</td></tr>
  </tbody>
</table>
<button
  class="edit"
  onclick={() => {
    rows = [...rows, "Three"];
    span = 2;
    isCollapsed = true;
    note = "A much longer note";
  }}>Edit</button
>

<style>
  td {
    border: 3px solid;
  }
  .collapsed {
    border-collapse: collapse;
  }
</style>
