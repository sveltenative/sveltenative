<script lang="ts">
  const label = "Yellow";
</script>

<input id="fruit" list="fruits" />
<input id="plain" />
<datalist id="fruits">
  <option value="Apple"></option>
  <option value="Banana">{label}</option>
  <option value="Cherry" disabled></option>
  <option value=""></option>
</datalist>
