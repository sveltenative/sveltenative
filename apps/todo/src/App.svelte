<script lang="ts">
  import type { Filter } from "./todos.svelte.ts";
  import { Todos } from "./todos.svelte.ts";

  const todos = new Todos();
  const filters: Array<[Filter, string]> = [
    ["all", "All"],
    ["active", "Active"],
    ["done", "Done"],
  ];
  let draft = $state("");

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    todos.add(draft);
    draft = "";
  }
</script>

<main>
  <h1>Todos</h1>
  <form onsubmit={submit}>
    <input
      class="new"
      bind:value={draft}
      placeholder="What needs doing?"
      aria-label="New todo"
      enterkeyhint="done"
      autocomplete="off"
    />
    <button class="add" disabled={draft.trim() === ""}>Add</button>
  </form>

  {#if todos.items.length > 0}
    <nav>
      {#each filters as [value, label] (value)}
        <button
          class="filter"
          aria-pressed={todos.filter === value}
          onclick={() => (todos.filter = value)}>{label}</button
        >
      {/each}
    </nav>
  {/if}

  <ul>
    {#each todos.visible as todo (todo.id)}
      <li class={{ done: todo.isDone }}>
        <label>
          <input
            type="checkbox"
            bind:checked={todo.isDone}
            onchange={() => todos.save()}
          />
          <span>{todo.title}</span>
        </label>
        <button
          class="delete"
          aria-label="Delete {todo.title}"
          onclick={() => todos.remove(todo.id)}>×</button
        >
      </li>
    {:else}
      <li class="empty">
        {todos.items.length === 0 ? "Nothing to do yet." : "Nothing here."}
      </li>
    {/each}
  </ul>

  {#if todos.items.length > 0}
    <footer>
      <p class="remaining">
        {todos.remaining}
        {todos.remaining === 1 ? "item" : "items"} left
      </p>
      <button
        class="clear"
        disabled={todos.remaining === todos.items.length}
        onclick={() => todos.clearDone()}>Clear done</button
      >
    </footer>
  {/if}
</main>

<style>
  :global(html) {
    color-scheme: light dark;
    --ink: oklch(0.25 0.02 260);
    --muted: oklch(0.55 0.02 260);
    --line: oklch(0.9 0.01 260);
    --surface: oklch(0.98 0.005 260);
    --field: white;
    --accent: oklch(0.6 0.2 260);
    background: var(--surface);
    color: var(--ink);
    accent-color: var(--accent);
  }

  @media (prefers-color-scheme: dark) {
    :global(html) {
      --ink: oklch(0.94 0.01 260);
      --muted: oklch(0.7 0.02 260);
      --line: oklch(0.32 0.02 260);
      --surface: oklch(0.18 0.02 260);
      --field: oklch(0.24 0.02 260);
      --accent: oklch(0.7 0.17 260);
    }
  }

  :global(body) {
    margin: 0;
  }

  main {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: calc(env(safe-area-inset-top) + 24px)
      calc(env(safe-area-inset-right) + 20px)
      calc(env(safe-area-inset-bottom) + 24px)
      calc(env(safe-area-inset-left) + 20px);
    font-family: system-ui, sans-serif;
  }

  h1 {
    margin: 0;
    font-size: 2rem;
    font-weight: 700;
  }

  form {
    display: flex;
    gap: 8px;
  }

  .new {
    flex: 1;
    min-width: 0;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--field);
    color: var(--ink);
    font-size: 1rem;
  }

  button {
    border: none;
    border-radius: 12px;
    font-size: 1rem;
  }

  .add {
    padding: 12px 18px;
    background: var(--accent);
    color: white;
    font-weight: 600;

    &:disabled {
      opacity: 0.4;
    }
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .filter {
    padding: 6px 14px;
    background: transparent;
    color: var(--muted);

    &[aria-pressed="true"] {
      background: var(--line);
      color: var(--ink);
      font-weight: 600;
    }
  }

  ul {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    border-bottom: 1px solid var(--line);
  }

  label {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 14px 0;
    font-size: 1.0625rem;
  }

  input[type="checkbox"] {
    width: 22px;
    height: 22px;
    margin: 0;
  }

  .done span {
    color: var(--muted);
    text-decoration: line-through;
  }

  .delete {
    padding: 8px 12px;
    background: transparent;
    color: var(--muted);
    font-size: 1.5rem;
  }

  .empty {
    padding: 24px 0;
    border: none;
    color: var(--muted);
    justify-content: center;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .remaining {
    margin: 0;
    color: var(--muted);
  }

  .clear {
    padding: 6px 0;
    background: transparent;
    color: var(--accent);

    &:disabled {
      color: var(--muted);
      opacity: 0.5;
    }
  }
</style>
