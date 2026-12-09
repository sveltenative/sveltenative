---
title: Form actions
---

Form actions work on a device with `use:enhance`. A form posts to the action on your server (the dev server in development, and `app.origin` in a [release build](building-for-release)), and SvelteKit applies the result on the device without leaving the page:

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

When the user taps Add (or presses return in the text field), `use:enhance` posts the form's data with `fetch`, sets `form` and `page.form` from the action's result, and reruns the page's `load` functions. A `fail` sets `form` without a navigation, and a `redirect` navigates on the client, as on the web.

Named actions work the same way, through `action="?/name"` on the form or `formaction` on a submit button:

```svelte
<form method="POST" action="?/clear" use:enhance>
  <button>Clear the list</button>
</form>
```

## Progressive enhancement

On the web, a form without `use:enhance` still works without JavaScript, because the browser posts it and loads the page the server sends back. A native app has no such fallback, since JavaScript always runs and there's no document for the server to send back.

Without `use:enhance`, the native DOM posts the form with `fetch`, and the app restarts at the response's URL as a [full-page navigation](sveltekit-on-native#limits). The action runs, but its result is lost, so `form` is empty after the restart.

We recommend `use:enhance` on every form with `method="POST"`. Since JavaScript always runs on a device, the enhanced path is the only one a user ever takes.

## Form controls

A form submits the way it does in a browser: a tap on a submit button, `requestSubmit()`, or the return key in a text field (which submits a form with no submit button only when it has a single text field). The `submit` event can be canceled and has `event.submitter` (the button that was tapped).

There are a few limits:

- `required`, `pattern`, and the other constraints stop a submit and focus the first invalid field, the way a browser does, but no message bubble appears (show `validationMessage` yourself, and still validate in the action and return a `fail`)
- `FormData` leaves out file inputs
- forms with `method="GET"` haven't been tested with SvelteKit's router on a device yet
