---
title: Loading data
---

`load` functions work on a device the way they do in the browser, once the first page has loaded. A server `load` runs on your server...

```ts
/// file: src/routes/todos/+page.server.ts
import type { PageServerLoad } from "./$types";
import { db } from "$lib/server/db";

export const load: PageServerLoad = async () => {
  return { todos: await db.todos.list() };
};
```

...and the device asks for its result, while a universal `load` runs on the device itself:

```ts
/// file: src/routes/todos/+page.ts
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ data, fetch }) => {
  const response = await fetch("/api/stats");
  return { ...data, stats: await response.json() };
};
```

The page gets the combined `data` prop, as usual.

## `__data.json` requests

Because there's no server-side rendering on a device, every navigation, including the first one, is a client-side navigation. For a route with a server `load`, SvelteKit's router fetches `__data.json` for that route from the server, the same request a browser makes when you click a link after the page has loaded.

The server is the dev server in development, and the origin you set with `app.origin` in a [release build](building-for-release). The one exception is a [prerendered](https://svelte.dev/docs/kit/page-options#prerender) route, whose `__data.json` the build copies into the app, so it loads without the network.

Because the request goes through the platform's networking (`URLSession` on iOS and OkHttp on Android) and its cookie store, a session cookie that your server sets reaches `load` through `cookies`, as it would in a browser.

The first frame of the app waits for the first route's `__data.json`, since nothing renders on the server.

## `fetch` in universal `load`

The `fetch` that a universal `load` gets is SvelteKit's, wrapped around the device's own `fetch`. Relative URLs resolve against the app's origin, which means they reach the same server as `__data.json`. Each call is a real request (there's no server-rendered response to reuse, as there is during hydration in a browser).

## Streaming

A server `load` can return promises, and they stream to the device as they resolve, just as they do in the browser:

```ts
/// file: src/routes/feed/+page.server.ts
import type { PageServerLoad } from "./$types";
import { loadPosts } from "$lib/server/posts";

export const load: PageServerLoad = () => ({
  title: "Feed",
  posts: loadPosts(),
});
```

```svelte
<!--- file: src/routes/feed/+page.svelte --->
<script lang="ts">
  let { data } = $props();
</script>

<h1>{data.title}</h1>

{#await data.posts}
  <p>Loading posts...</p>
{:then posts}
  {#each posts as post (post.id)}
    <p>{post.text}</p>
  {/each}
{/await}
```

The page renders with `title` right away. Since the device reads the response body as the bytes arrive, `posts` resolves when the server sends it, while the response stays open.

## Invalidation

`invalidate`, `invalidateAll`, and `depends` work as they do on the web. Invalidating a URL reruns the universal `load` functions that fetched it, and invalidating a custom identifier reruns the `load` functions that declared it with `depends`:

```svelte
<script lang="ts">
  import { invalidate, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
</script>

<button onclick={() => invalidate(resolve("/api/stats"))}>Refresh stats</button>
<button onclick={() => invalidate("app:todos")}>Refresh todos</button>
<button onclick={() => invalidateAll()}>Refresh everything</button>
```

## Errors

An error from a server or universal `load` renders the nearest `+error.svelte`. `handleError` shapes `page.error` from `hooks.server.ts` when the `load` runs on the server. On the device, the source is `hooks.client.ts` instead.
