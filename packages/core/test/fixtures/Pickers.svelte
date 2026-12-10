<script lang="ts">
  let note = $state("first");
</script>

<textarea id="static"
  >multi
line</textarea
>
<textarea id="dynamic">{note}</textarea>
<button onclick={() => (note = "second")}>Edit</button>
