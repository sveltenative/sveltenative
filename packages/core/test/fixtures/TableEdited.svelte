<script lang="ts">
  const note = "A much longer note";
</script>

<table class="collapsed">
  <caption>{note}</caption>
  <tbody>
    <tr><td>One</td><td class="wide">{note}</td></tr>
    <tr><td>Two</td><td class="wide">{note}</td></tr>
    <tr><td>Three</td><td class="wide">{note}</td></tr>
    <tr><td colspan="2">Span</td><td>Tail</td></tr>
  </tbody>
</table>
<button class="edit">Edit</button>

<style>
  td {
    border: 3px solid;
  }
  .collapsed {
    border-collapse: collapse;
  }
</style>
