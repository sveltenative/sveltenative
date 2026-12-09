<script lang="ts">
  import { snapshot } from "$app/navigation";

  let note = $state("");

  snapshot({
    id: "note",
    capture: () => note,
    restore: (value) => {
      note = value;
    },
  });
</script>

<input aria-label="Note" bind:value={note} />
<p class="note">{note}</p>
