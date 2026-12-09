<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { journal } from "#lib/journal.svelte.ts";

  let isLocked = $state(false);

  beforeNavigate(({ cancel, to }) => {
    if (!isLocked) return;
    cancel();
    journal.push(`canceled ${to?.url.pathname ?? ""}`);
  });
</script>

<label><input type="checkbox" bind:checked={isLocked} /> Lock</label>
