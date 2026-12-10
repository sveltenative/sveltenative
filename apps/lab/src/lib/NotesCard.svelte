<script lang="ts">
  import Button from "#lib/components/ui/button.svelte";
  import { Notes } from "./notes.svelte.ts";

  const notes = new Notes();
  let draft = $state("");

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    void notes.add(draft);
    draft = "";
  }
</script>

<section class="flex flex-col gap-3 rounded-lg border border-border p-4">
  <h2 class="font-medium">Notes</h2>
  <p class="text-sm text-muted-foreground">
    Saved in IndexedDB, so they stay after the app restarts.
  </p>
  <form class="flex gap-2" onsubmit={submit}>
    <input
      class="note-input h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-base"
      bind:value={draft}
      placeholder="Write a note"
      aria-label="New note"
      autocomplete="off"
    />
    <Button type="submit" class="add-note">Add</Button>
  </form>
  {#if notes.isLoaded}
    <ul class="notes flex flex-col gap-1">
      {#each notes.items as note (note.id)}
        <li class="flex items-center justify-between gap-2 text-sm">
          <span class="note">{note.text}</span>
          <Button
            variant="ghost"
            aria-label={`Delete ${note.text}`}
            onclick={() => notes.remove(note.id)}>Delete</Button
          >
        </li>
      {:else}
        <li class="text-sm text-muted-foreground">No notes yet.</li>
      {/each}
    </ul>
  {/if}
</section>
