---
title: Routing and navigation
---

Routing on a device is SvelteKit's own client-side router, running on Hermes. Routes come from `src/routes` as usual. The native app gives the router the browser pieces it needs: `location`, `history`, `popstate`, and click events on links. So links, `goto`, and the navigation lifecycle work without changes:

```svelte
<!--- file: src/routes/+layout.svelte --->
<script lang="ts">
  import { afterNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { navigating } from "$app/state";

  let { children } = $props();

  afterNavigate(({ type, to }) => {
    console.log(type, to?.url.pathname);
  });
</script>

<nav>
  <a href={resolve("/")}>Todos</a>
  <a href={resolve("/settings")}>Settings</a>
</nav>

{#if navigating.to}
  <p>Loading {navigating.to.url.pathname}...</p>
{/if}

{@render children()}
```

## Links

SvelteKit intercepts a tap on an `<a>`, which fires `click` the way it does in mobile Chrome, and navigates on the client. Links that SvelteKit leaves alone follow the browser's rules:

- a link to another origin, or one with a `target` other than `_self`, opens in the system browser (or the app that handles the URL), and so does `window.open`
- a link to a fragment on the current page (`#comments`) scrolls the element with that `id` into view and fires `hashchange`
- a link with `data-sveltekit-reload` is a full-page navigation, which restarts the app at that URL. See the [limits](sveltekit-on-native#limits) of full-page navigations

## `goto`

`goto` navigates on the client, as it does in the browser:

```svelte
<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
</script>

<button onclick={() => goto(resolve("/settings"))}>Settings</button>
```

`beforeNavigate` can cancel a navigation, and `onNavigate` and `afterNavigate` run in the same order as on the web.

## Preloading

`data-sveltekit-preload-data` works on a device. Because a native tap starts with `pointerdown` and `touchstart`, the way it does on a phone's browser, a link with `"hover"` or `"tap"` starts loading the next page's data as soon as the finger touches it, so the data is usually on its way before `click` fires:

```html
<!--- file: src/app.html --->
<body data-sveltekit-preload-data="hover">
  <div style="display: contents">%sveltekit.body%</div>
</body>
```

`preloadData` and `preloadCode` from `$app/navigation` work too.

## Scroll restoration and snapshots

A device keeps a history stack the way a browser tab does, and SvelteKit restores scroll positions on back and forward from it. Because the document scrolls the viewport, a page that scrolled 600 pixels down is back at 600 when you return to it. [Snapshots](https://svelte.dev/docs/kit/snapshots) restore the same way.

Both live in `sessionStorage`. The app keeps them, along with its history, across a full-page navigation and a reload until it restarts. Going back to a page from before a full-page navigation restarts the app at that page, the way a browser loads the page again.

## Going back

On Android, the system back button and the back gesture go back through the app's history first. When the app is at the first entry of its history, back does what it does in any other Android app, which usually closes it.

Because there's no back button on iOS, a swipe from the left edge of the screen does the same thing. The swipe goes back when it travels more than a third of the screen's width or ends with enough speed. If the app is at its first entry, the swipe does nothing.

Both call `history.back()`, which fires `popstate` and makes SvelteKit navigate. If a [dialog, sheet, or popover](dialogs-and-sheets) is open, Android's back closes it first, as an Escape key would.
