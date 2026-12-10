---
title: Form actions
---

Form actions work on a device with or without `use:enhance`. With `use:enhance`, a form posts to the action on your server (the dev server in development, and `app.origin` in a [release build](building-for-release)). SvelteKit applies the result on the device without leaving the page:

```ts
/// file: src/routes/todos/+page.server.ts
import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { db } from "$lib/server/db";

export const load: PageServerLoad = async () => ({
  todos: await db.todos.list(),
});

export const actions: Actions = {
  default: async ({ request }) => {
    const data = await request.formData();
    const text = String(data.get("text") ?? "").trim();
    if (text === "") return fail(400, { missing: true });
    await db.todos.add(text);
    return { added: text };
  },
};
```

```svelte
<!--- file: src/routes/todos/+page.svelte --->
<script lang="ts">
  import { enhance } from "$app/forms";

  let { data, form } = $props();
</script>

<form method="POST" use:enhance>
  <input name="text" aria-label="New todo" />
  <button>Add</button>
</form>

{#if form?.missing}
  <p>Write something first</p>
{/if}

<ul>
  {#each data.todos as todo (todo.id)}
    <li>{todo.text}</li>
  {/each}
</ul>
```

When the user taps Add (or presses return in the text field), `use:enhance` posts the form's data with `fetch`, sets `form` and `page.form` from the action's result, and reruns the page's `load` functions. A `fail` sets `form` without a navigation, while a `redirect` navigates on the client, as on the web.

Named actions work the same way, through `action="?/name"` on the form or `formaction` on a submit button:

```svelte
<form method="POST" action="?/clear" use:enhance>
  <button>Clear the list</button>
</form>
```

## Without `use:enhance`

On the web, a form without `use:enhance` still works without JavaScript, because the browser posts it and loads the page the server sends back. On a device, the app posts the form and renders the result itself, since there's no server-rendered page to load. You get the same result the browser would show:

- a `fail` or a successful result renders the action's page with `form`, `page.form`, and `page.status` set. A successful result also resets the form and reruns the page's `load` functions
- a `redirect` navigates to its location
- an `error` renders the nearest `+error.svelte` with its status and message

Each submission adds a history entry, as a browser's does, which is why back returns to the page before it. Unlike in the browser, components keep their state, as they do with `use:enhance`. Use `use:enhance` when you want to keep the page in place or customize what happens after the action runs.

## Form controls

A form submits the way it does in a browser: a tap on a submit button, `requestSubmit()`, or the return key in a text field (which submits a form with no submit button only when it has a single text field). The `submit` event can be canceled and has `event.submitter` (the button that was tapped).

`required`, `pattern`, and the other constraints stop a submit the way a browser does: they focus the first invalid field and show its `validationMessage` in a native bubble. But you should still validate in the action and return a `fail`.

Forms with `method="GET"` have not been tested on a device with SvelteKit's router yet.
