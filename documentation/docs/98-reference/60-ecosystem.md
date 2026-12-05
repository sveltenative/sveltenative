---
title: Svelte packages
---

This page lists every package on svelte.dev's [packages page](https://svelte.dev/packages) and whether it runs in a Svelte Native app. A script in the Svelte Native repository writes it: the script downloads the latest version of each package, compiles its components the way an app build does, and renders the packages that have a test. Svelte Native compiles every component in Svelte 5 runes mode, including the components in your dependencies, so a package written in Svelte 4 syntax doesn't run. CI runs it every week and opens an issue when a row changes. To use a package that isn't listed, import it in a small screen and build the app. Svelte reports what the custom renderer can't compile.

The **Status** column has one of these values:

- **Works**: it runs without changes.
- **Works with setup**: it runs after the setup that its note describes.
- **Partly works**: part of it runs, and the note says which part doesn't.
- **Build or server only**: it runs on your build machine or your backend, not in the app.
- **Doesn't run**: it's written in Svelte 4 syntax, or it needs the DOM, a canvas, or a browser, and the note says what to use instead.
- **Not checked yet**: nothing has run it in an app.

The **Components** column says how many of the package's `.svelte` files compile with Svelte Native: all, some, or none. It's empty when the package has no components. A component that compiles can still need the DOM when it runs. The **Render test** column says whether the package's render test passes.

## Svelte CLI add-ons

| Package                                                                          | Status               | Components | Render test | Notes                                                                                                                                              |
| -------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`tailwindcss`](https://www.npmjs.com/package/tailwindcss)                       | Works with setup     |            |             | Classes become native modifiers through the Vite plugin.                                                                                           |
| [`drizzle-orm`](https://www.npmjs.com/package/drizzle-orm)                       | Build or server only |            |             | It queries a database from a server. Call that server from the app with TanStack Query, tRPC, or oRPC.                                             |
| [`mdsvex`](https://www.npmjs.com/package/mdsvex)                                 | Works with setup     | All        |             | Markdown compiles to the HTML tags that the host draws.                                                                                            |
| [`better-auth`](https://www.npmjs.com/package/better-auth)                       | Works with setup     |            |             | The client signs in over `fetch`, and its session store works with `$session`, but social sign-in doesn't work yet.                                |
| [`storybook`](https://www.npmjs.com/package/storybook)                           | Doesn't run          |            |             | It runs components in a browser. The example app's Catalog tab shows every element, and `@sveltenative/core/testing` renders components in Vitest. |
| [`prettier`](https://www.npmjs.com/package/prettier)                             | Works                |            |             | `prettier-plugin-svelte` formats native elements like any other tag.                                                                               |
| [`eslint`](https://www.npmjs.com/package/eslint)                                 | Works with setup     |            |             | Add the preset from `@sveltenative/core/eslint`, which reports browser APIs that the app doesn't have.                                             |
| [`vitest`](https://www.npmjs.com/package/vitest)                                 | Works with setup     |            |             | Render components with `@sveltenative/core/testing`.                                                                                               |
| [`playwright`](https://www.npmjs.com/package/playwright)                         | Doesn't run          |            |             | It drives a browser. Use XCUITest for UI tests on a simulator, and `@sveltenative/core/testing` for component tests.                               |
| [`@inlang/paraglide-js`](https://www.npmjs.com/package/@inlang/paraglide-js)     | Works with setup     |            |             | The app picks the device's language from messages that compile ahead of time.                                                                      |
| [`@sveltejs/enhanced-img`](https://www.npmjs.com/package/@sveltejs/enhanced-img) | Build or server only |            |             | It writes `picture` elements for browsers at build time, but for images in the app's asset catalog, use `img` with `asset`.                        |
| [`@sveltejs/mcp`](https://www.npmjs.com/package/@sveltejs/mcp)                   | Works                |            |             | It runs alongside Svelte Native's own MCP server.                                                                                                  |

## Component libraries

| Package                                                                              | Status       | Components | Render test | Notes                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------ | ------------ | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shadcn-svelte`](https://www.npmjs.com/package/shadcn-svelte)                       | Doesn't run  |            |             | Its components are built on bits-ui and HTML elements; use native elements with Tailwind classes, where the shadcn/ui theme variables map.                                                        |
| [`bits-ui`](https://www.npmjs.com/package/bits-ui)                                   | Doesn't run  | All        |             | Its components render HTML elements and measure them in the DOM. Use native elements such as `sn-menu`, `popover`, and `sheet` instead.                                                           |
| [`@skeletonlabs/skeleton`](https://www.npmjs.com/package/@skeletonlabs/skeleton)     | Partly works |            |             | Its themes and its button, card, input, and preset classes map in both color schemes, while its components, in `@skeletonlabs/skeleton-svelte`, render HTML elements.                             |
| [`flowbite-svelte`](https://www.npmjs.com/package/flowbite-svelte)                   | Doesn't run  | Some       |             | Its components render HTML elements and use `{@html}`, `<svelte:window>`, and transitions on HTML elements. Use native elements with Tailwind classes instead.                                    |
| [`@ark-ui/svelte`](https://www.npmjs.com/package/@ark-ui/svelte)                     | Doesn't run  | All        |             | Its components are built on Zag.js, which drives HTML elements. Use native elements with Tailwind classes instead.                                                                                |
| [`daisyui`](https://www.npmjs.com/package/daisyui)                                   | Partly works |            |             | Its button, card, and input classes map in both color schemes, along with modifiers such as `btn-primary` and `btn-outline`, but styles for children, pseudo-elements, and disabled states don't. |
| [`svelte-material-ui`](https://www.npmjs.com/package/svelte-material-ui)             | Doesn't run  |            |             | Its components, in the `@smui` packages, render HTML elements styled with CSS. Native elements already follow the platform's design.                                                              |
| [`carbon-components-svelte`](https://www.npmjs.com/package/carbon-components-svelte) | Doesn't run  | Some       |             | Its Svelte 4 components use `on:` directives and render HTML elements. Use native elements with Tailwind classes instead.                                                                         |
| [`melt`](https://www.npmjs.com/package/melt)                                         | Doesn't run  | All        |             | Its builders spread attributes and handlers onto HTML elements and measure them in the DOM. Use native elements with Tailwind classes instead.                                                    |
| [`@sveltestrap/sveltestrap`](https://www.npmjs.com/package/@sveltestrap/sveltestrap) | Doesn't run  | Some       |             | Its Svelte 4 Bootstrap components use `on:` directives and render HTML elements. Use native elements with Tailwind classes instead.                                                               |
| [`m3-svelte`](https://www.npmjs.com/package/m3-svelte)                               | Doesn't run  | Some       |             | Its Material 3 components render HTML elements with transitions on them. Native elements already follow the platform's design.                                                                    |

## SvelteKit adapters

| Package                                                                                      | Status               | Components | Render test | Notes                                                                                           |
| -------------------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ----------------------------------------------------------------------------------------------- |
| [`@sveltejs/adapter-node`](https://www.npmjs.com/package/@sveltejs/adapter-node)             | Build or server only |            |             | It builds a SvelteKit app for Node. Use it for the SvelteKit backend that the app calls.        |
| [`@sveltejs/adapter-cloudflare`](https://www.npmjs.com/package/@sveltejs/adapter-cloudflare) | Build or server only |            |             | It builds a SvelteKit app for Cloudflare. Use it for the SvelteKit backend that the app calls.  |
| [`@sveltejs/adapter-netlify`](https://www.npmjs.com/package/@sveltejs/adapter-netlify)       | Build or server only |            |             | It builds a SvelteKit app for Netlify. Use it for the SvelteKit backend that the app calls.     |
| [`@sveltejs/adapter-vercel`](https://www.npmjs.com/package/@sveltejs/adapter-vercel)         | Build or server only |            |             | It builds a SvelteKit app for Vercel. Use it for the SvelteKit backend that the app calls.      |
| [`@sveltejs/adapter-static`](https://www.npmjs.com/package/@sveltejs/adapter-static)         | Build or server only |            |             | It builds a static site. Use it for the SvelteKit backend that the app calls.                   |
| [`@sveltejs/adapter-bun`](https://www.npmjs.com/package/@sveltejs/adapter-bun)               | Build or server only |            |             | It builds a SvelteKit app for Bun. Use it for the SvelteKit backend that the app calls.         |
| [`@deno/svelte-adapter`](https://www.npmjs.com/package/@deno/svelte-adapter)                 | Build or server only |            |             | It builds a SvelteKit app for Deno Deploy. Use it for the SvelteKit backend that the app calls. |
| [`amplify-adapter`](https://www.npmjs.com/package/amplify-adapter)                           | Build or server only |            |             | It builds a SvelteKit app for AWS Amplify. Use it for the SvelteKit backend that the app calls. |
| [`svelte-kit-sst`](https://www.npmjs.com/package/svelte-kit-sst)                             | Build or server only |            |             | It builds a SvelteKit app for AWS Lambda. Use it for the SvelteKit backend that the app calls.  |

## Content

| Package                                                                                        | Status               | Components | Render test | Notes                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@content-collections/core`](https://www.npmjs.com/package/@content-collections/core)         | Build or server only |            |             | It turns content files into typed data at build time, so a backend can serve the data to the app.                                                       |
| [`svelte-exmarkdown`](https://www.npmjs.com/package/svelte-exmarkdown)                         | Works                | All        | Passes      | Markdown renders as `h1`, `p`, `strong`, `a`, `ul`, and `li`, which the host draws.                                                                     |
| [`@magidoc/plugin-svelte-marked`](https://www.npmjs.com/package/@magidoc/plugin-svelte-marked) | Doesn't run          | Some       |             | Its HTML renderer uses `{@html}`, and about half of its components are written in Svelte 4 syntax, which Svelte Native doesn't compile.                 |
| [`@prismicio/svelte`](https://www.npmjs.com/package/@prismicio/svelte)                         | Doesn't run          | All        |             | Its rich text and head components use `{@html}` and `<svelte:head>`. Fetch content with `@prismicio/client` and render it with native elements instead. |
| [`carta-md`](https://www.npmjs.com/package/carta-md)                                           | Doesn't run          | Some       |             | The editor is a `textarea` that it measures in the DOM. Use `textarea` to edit, and svelte-exmarkdown to preview.                                       |
| [`@sveltepress/vite`](https://www.npmjs.com/package/@sveltepress/vite)                         | Build or server only |            |             | It builds documentation sites.                                                                                                                          |
| [`@evidence-dev/evidence`](https://www.npmjs.com/package/@evidence-dev/evidence)               | Build or server only | Some       |             | It builds data reports as a SvelteKit site.                                                                                                             |
| [`@embedpdf/svelte-pdf-viewer`](https://www.npmjs.com/package/@embedpdf/svelte-pdf-viewer)     | Doesn't run          | None       |             | It renders PDFs into a `div` with a WebAssembly engine; show PDFs with PDFKit through a native component instead.                                       |
| [`svelte-pdf`](https://www.npmjs.com/package/svelte-pdf)                                       | Doesn't run          | Some       |             | It's written in Svelte 4 syntax and draws PDF.js pages on a `canvas`; show PDFs with PDFKit through a native component instead.                         |

## Rich text editing

| Package                                                                | Status      | Components | Render test | Notes                                                                                                |
| ---------------------------------------------------------------------- | ----------- | ---------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| [`prosekit`](https://www.npmjs.com/package/prosekit)                   | Doesn't run |            |             | Its editors are built on ProseMirror, which edits the DOM. Use `textarea` instead.                   |
| [`svedit`](https://www.npmjs.com/package/svedit)                       | Doesn't run | Some       |             | It edits the DOM through `contenteditable`. Use `textarea` instead.                                  |
| [`svelte-lexical`](https://www.npmjs.com/package/svelte-lexical)       | Doesn't run | All        |             | Lexical edits the DOM through `contenteditable`. Use `textarea` instead.                             |
| [`typewriter-editor`](https://www.npmjs.com/package/typewriter-editor) | Doesn't run | None       |             | It's written in Svelte 4 syntax and edits the DOM through `contenteditable`; use `textarea` instead. |

## Data visualization

| Package                                                                  | Status      | Components | Render test | Notes                                                                                                                                                         |
| ------------------------------------------------------------------------ | ----------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`layerchart`](https://www.npmjs.com/package/layerchart)                 | Doesn't run | Some       |             | Its charts measure `div` elements, and some draw on a `canvas`; draw charts with d3 in an `svg`, or use `@sveltenative/charts`.                               |
| [`layercake`](https://www.npmjs.com/package/layercake)                   | Doesn't run | Some       |             | Its `Svg` layers compile, but the `LayerCake` component measures a `div`, so nothing renders; draw charts with d3 in an `svg`, or use `@sveltenative/charts`. |
| [`svelte-maplibre`](https://www.npmjs.com/package/svelte-maplibre)       | Doesn't run | Some       |             | MapLibre draws maps into a `div` with WebGL; show maps with MapKit through a native component instead.                                                        |
| [`@xyflow/svelte`](https://www.npmjs.com/package/@xyflow/svelte)         | Doesn't run | Some       |             | Its node graphs are built on `div` elements, DOM measurements, and pointer events.                                                                            |
| [`svelte-maplibre-gl`](https://www.npmjs.com/package/svelte-maplibre-gl) | Doesn't run | All        |             | MapLibre draws maps into a `div` with WebGL; show maps with MapKit through a native component instead.                                                        |

## Auth

| Package                                                                          | Status               | Components | Render test | Notes                                                                                                                                                  |
| -------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`@supabase/ssr`](https://www.npmjs.com/package/@supabase/ssr)                   | Build or server only |            |             | It keeps Supabase sessions in a server's cookies.                                                                                                      |
| [`altcha`](https://www.npmjs.com/package/altcha)                                 | Doesn't run          |            |             | Its CAPTCHA is a web component, which needs the DOM.                                                                                                   |
| [`svelte-clerk`](https://www.npmjs.com/package/svelte-clerk)                     | Doesn't run          | All        |             | Clerk's components mount Clerk's own DOM interface into a `div`; use Clerk's iOS SDK through a native module instead.                                  |
| [`svelte-session-manager`](https://www.npmjs.com/package/svelte-session-manager) | Not checked yet      | All        |             | Its session store doesn't touch the DOM, but its form component binds an `input`. It hasn't been run yet.                                              |
| [`svelte-kit-sessions`](https://www.npmjs.com/package/svelte-kit-sessions)       | Build or server only |            |             | It keeps sessions in SvelteKit server hooks.                                                                                                           |
| [`@passlock/browser`](https://www.npmjs.com/package/@passlock/browser)           | Doesn't run          |            |             | Passkey sign-in uses the browser's WebAuthn API, which the app doesn't have; use passkeys from AuthenticationServices through a native module instead. |

## Third party services

| Package                                                                | Status               | Components | Render test | Notes                                                                                                              |
| ---------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| [`@sentry/svelte`](https://www.npmjs.com/package/@sentry/svelte)       | Not checked yet      |            |             | It builds on `@sentry/browser`, which needs browser globals. It hasn't been run yet.                               |
| [`@sentry/sveltekit`](https://www.npmjs.com/package/@sentry/sveltekit) | Build or server only |            |             | It reports errors from a SvelteKit server and its pages.                                                           |
| [`svelte-stripe`](https://www.npmjs.com/package/svelte-stripe)         | Doesn't run          | All        |             | Stripe Elements mount iframes into `div` elements; use Stripe's iOS SDK through a native component instead.        |
| [`@storyblok/svelte`](https://www.npmjs.com/package/@storyblok/svelte) | Not checked yet      | All        |             | Its components compile, but it hasn't been rendered yet. Rich text comes as an HTML string, which needs `{@html}`. |

## Internationalization (i18n)

| Package                                                            | Status           | Components | Render test | Notes                                                                     |
| ------------------------------------------------------------------ | ---------------- | ---------- | ----------- | ------------------------------------------------------------------------- |
| [`@wuchale/svelte`](https://www.npmjs.com/package/@wuchale/svelte) | Works with setup | All        | Passes      | It finds the text in native elements too; add its Vite plugin and config. |
| [`i18n-js`](https://www.npmjs.com/package/i18n-js)                 | Works            |            |             | Its translations and formatting are plain JavaScript.                     |

## Media

| Package                                                                                | Status          | Components | Render test | Notes                                                                                                                                                                        |
| -------------------------------------------------------------------------------------- | --------------- | ---------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@unpic/svelte`](https://www.npmjs.com/package/@unpic/svelte)                         | Partly works    | All        | Passes      | The `img` loads its sized `src`, but the layout comes in a `style` string, which the host doesn't apply. Set the image's size with `width` and `height` or Tailwind classes. |
| [`@poppanator/sveltekit-svg`](https://www.npmjs.com/package/@poppanator/sveltekit-svg) | Not checked yet |            |             | Its Vite plugin turns SVG files into components that draw `svg`. It hasn't been used in an app build yet.                                                                    |
| [`svelte-easy-crop`](https://www.npmjs.com/package/svelte-easy-crop)                   | Doesn't run     | None       |             | It's written in Svelte 4 syntax, measures elements in the DOM, and listens for `window` events.                                                                              |
| [`@uppy/svelte`](https://www.npmjs.com/package/@uppy/svelte)                           | Doesn't run     | Some       |             | Its components are written in Svelte 4 syntax, and Uppy's dashboard mounts its own DOM interface into `div` elements; use `input type="file"` instead.                       |
| [`scrolly-video`](https://www.npmjs.com/package/scrolly-video)                         | Doesn't run     | None       |             | It's written in Svelte 4 syntax and draws video frames on a `canvas` as the page scrolls.                                                                                    |

## Individual components

| Package                                                                              | Status           | Components | Render test | Notes                                                                                                              |
| ------------------------------------------------------------------------------------ | ---------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| [`@tanstack/svelte-table`](https://www.npmjs.com/package/@tanstack/svelte-table)     | Works            | All        | Passes      | Rows render in your own markup, such as an `sn-list`, and sort when the column's sorting changes.                  |
| [`@ai-sdk/svelte`](https://www.npmjs.com/package/@ai-sdk/svelte)                     | Works with setup | All        | Passes      | Its `Chat` streams replies over `fetch`; give its transport a full URL.                                            |
| [`@tanstack/svelte-virtual`](https://www.npmjs.com/package/@tanstack/svelte-virtual) | Doesn't run      |            |             | It measures scroll containers in the DOM; use `sn-list` or a scrolling `div`, which only build the rows on screen. |
| [`virtua`](https://www.npmjs.com/package/virtua)                                     | Doesn't run      | All        |             | It measures scroll containers in the DOM; use `sn-list` or a scrolling `div`, which only build the rows on screen. |
| [`@event-calendar/core`](https://www.npmjs.com/package/@event-calendar/core)         | Doesn't run      | Some       |             | Its calendar is built on HTML elements and DOM measurements.                                                       |
| [`@c15t/svelte`](https://www.npmjs.com/package/@c15t/svelte)                         | Doesn't run      | All        |             | Its consent banners are built on HTML elements and manage browser cookies.                                         |

## Animations

| Package                                                                                        | Status      | Components | Render test | Notes                                                                                                       |
| ---------------------------------------------------------------------------------------------- | ----------- | ---------- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| [`@threlte/core`](https://www.npmjs.com/package/@threlte/core)                                 | Doesn't run | All        |             | Three.js renders into a `canvas` with WebGL; use RealityKit through a native component instead.             |
| [`@neoconfetti/svelte`](https://www.npmjs.com/package/@neoconfetti/svelte)                     | Doesn't run |            |             | Its action animates DOM elements. Use `keyframes` or `phases` animations instead.                           |
| [`svelte-motion`](https://www.npmjs.com/package/svelte-motion)                                 | Doesn't run | None       |             | Its Svelte 4 components animate DOM styles. Use transitions, `animation`, `keyframes`, or `phases` instead. |
| [`@lottiefiles/dotlottie-svelte`](https://www.npmjs.com/package/@lottiefiles/dotlottie-svelte) | Doesn't run | All        |             | It plays animations on a `canvas` with WebAssembly; use lottie-ios through a native component instead.      |
| [`@tsparticles/svelte`](https://www.npmjs.com/package/@tsparticles/svelte)                     | Doesn't run | None       |             | It's written in Svelte 4 syntax and draws particles on a `canvas`; draw them in an `svg` instead.           |
| [`@animotion/core`](https://www.npmjs.com/package/@animotion/core)                             | Doesn't run | Some       |             | Its slides are built on HTML elements and Reveal.js.                                                        |

## SEO

| Package                                                              | Status               | Components | Render test | Notes                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`svelte-meta-tags`](https://www.npmjs.com/package/svelte-meta-tags) | Partly works         | All        |             | `MetaTags`, imported from `svelte-meta-tags/MetaTags.svelte`, renders nothing, because an app has no document head. Importing from `svelte-meta-tags` fails, since `JsonLd` uses `{@html}`. Set a screen's title with `<sn-screen title>`. |
| [`super-sitemap`](https://www.npmjs.com/package/super-sitemap)       | Build or server only |            |             | It writes a sitemap from SvelteKit routes.                                                                                                                                                                                                 |
| [`svelte-seo`](https://www.npmjs.com/package/svelte-seo)             | Works                | All        |             | It renders nothing, because an app has no document head. Set a screen's title with `<sn-screen title>`.                                                                                                                                    |
| [`svead`](https://www.npmjs.com/package/svead)                       | Works                | All        |             | It renders nothing, because an app has no document head. Set a screen's title with `<sn-screen title>`.                                                                                                                                    |

## Devtools

| Package                                                                      | Status               | Components | Render test | Notes                                                                                                |
| ---------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| [`svelte-render-scan`](https://www.npmjs.com/package/svelte-render-scan)     | Doesn't run          | All        |             | It outlines DOM elements when they render again.                                                     |
| [`svelte-inspect-value`](https://www.npmjs.com/package/svelte-inspect-value) | Doesn't run          | Some       |             | Its inspector is built on HTML elements with transitions. Use `$inspect`, which logs to the console. |
| [`sonda`](https://www.npmjs.com/package/sonda)                               | Build or server only |            |             | It analyzes bundle sizes at build time.                                                              |

## Icons

| Package                                                                      | Status          | Components | Render test | Notes                                                                                                                 |
| ---------------------------------------------------------------------------- | --------------- | ---------- | ----------- | --------------------------------------------------------------------------------------------------------------------- |
| [`@iconify/tailwind4`](https://www.npmjs.com/package/@iconify/tailwind4)     | Doesn't run     |            |             | Its icons are CSS masks, which the host doesn't draw. Use `sn-icon`, or an SVG icon package such as `@lucide/svelte`. |
| [`@unocss/preset-icons`](https://www.npmjs.com/package/@unocss/preset-icons) | Doesn't run     |            |             | Its icons are CSS masks, which the host doesn't draw. Use `sn-icon`, or an SVG icon package such as `@lucide/svelte`. |
| [`@lucide/svelte`](https://www.npmjs.com/package/@lucide/svelte)             | Works           | All        | Passes      | Icons render as `svg` with `path` elements, which the host draws.                                                     |
| [`svelte-awesome`](https://www.npmjs.com/package/svelte-awesome)             | Doesn't run     | None       |             | Its components are written in Svelte 4 syntax, which Svelte Native doesn't compile.                                   |
| [`phosphor-svelte`](https://www.npmjs.com/package/phosphor-svelte)           | Works           | All        | Passes      | Icons render as `svg` with `rect` and `path` elements, which the host draws.                                          |
| [`unplugin-icons`](https://www.npmjs.com/package/unplugin-icons)             | Not checked yet |            |             | Its Vite plugin compiles icons into components that draw `svg`. It hasn't been used in an app build yet.              |

## Testing

| Package                                                                            | Status      | Components | Render test | Notes                                                                                 |
| ---------------------------------------------------------------------------------- | ----------- | ---------- | ----------- | ------------------------------------------------------------------------------------- |
| [`@testing-library/svelte`](https://www.npmjs.com/package/@testing-library/svelte) | Doesn't run |            |             | It renders into the DOM; use `@sveltenative/core/testing`, which has similar queries. |

## Bundler plugins

| Package                                                                                      | Status               | Components | Render test | Notes                                                                                                                        |
| -------------------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [`@sveltejs/vite-plugin-svelte`](https://www.npmjs.com/package/@sveltejs/vite-plugin-svelte) | Partly works         | None       |             | It compiles the app's components with the custom renderer set in `svelte.config.js`, but its Svelte inspector needs the DOM. |
| [`rollup-plugin-svelte`](https://www.npmjs.com/package/rollup-plugin-svelte)                 | Build or server only |            |             | It bundles with Rollup. Svelte Native apps build with Vite.                                                                  |
| [`svelte-loader`](https://www.npmjs.com/package/svelte-loader)                               | Build or server only |            |             | It bundles with webpack. Svelte Native apps build with Vite.                                                                 |
| [`esbuild-svelte`](https://www.npmjs.com/package/esbuild-svelte)                             | Build or server only |            |             | It bundles with esbuild. Svelte Native apps build with Vite.                                                                 |

## Routing

| Package                                                                | Status      | Components | Render test | Notes                                                                                                                      |
| ---------------------------------------------------------------------- | ----------- | ---------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`svelte5-router`](https://www.npmjs.com/package/svelte5-router)       | Doesn't run | All        |             | It routes on the browser's URL and history; use Svelte Native's routing, which uses native navigation stacks.              |
| [`@roxi/routify`](https://www.npmjs.com/package/@roxi/routify)         | Doesn't run | Some       |             | It routes on the browser's URL with Svelte 4 components; use Svelte Native's routing, which uses native navigation stacks. |
| [`svelte-pathfinder`](https://www.npmjs.com/package/svelte-pathfinder) | Doesn't run |            |             | Its store follows the browser's URL and history; use Svelte Native's routing, which uses native navigation stacks.         |
| [`universal-router`](https://www.npmjs.com/package/universal-router)   | Works       |            |             | It matches paths to handlers in plain JavaScript.                                                                          |

## Data fetching

| Package                                                                          | Status               | Components | Render test | Notes                                                                                                     |
| -------------------------------------------------------------------------------- | -------------------- | ---------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| [`@tanstack/svelte-query`](https://www.npmjs.com/package/@tanstack/svelte-query) | Works with setup     | All        |             | Queries run over `fetch`, and `connectQueryManagers` refetches them when the app comes to the foreground. |
| [`@urql/svelte`](https://www.npmjs.com/package/@urql/svelte)                     | Works                |            | Passes      | Its stores run queries over `fetch`.                                                                      |
| [`houdini`](https://www.npmjs.com/package/houdini)                               | Not checked yet      |            |             | Its GraphQL code generation needs a SvelteKit project. It hasn't been tried in an app yet.                |
| [`trpc-sveltekit`](https://www.npmjs.com/package/trpc-sveltekit)                 | Build or server only |            |             | It serves tRPC from SvelteKit hooks; call it from the app with the tRPC client.                           |
| [`@orpc/svelte-query`](https://www.npmjs.com/package/@orpc/svelte-query)         | Works with setup     |            |             | It connects oRPC to TanStack Query.                                                                       |
| [`sswr`](https://www.npmjs.com/package/sswr)                                     | Not checked yet      |            |             | It fetches data over `fetch`, but it hasn't been run yet.                                                 |

## Forms

| Package                                                                        | Status       | Components | Render test | Notes                                                                                                     |
| ------------------------------------------------------------------------------ | ------------ | ---------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| [`sveltekit-superforms`](https://www.npmjs.com/package/sveltekit-superforms)   | Partly works | None       |             | `superForm`, its stores, and client validation run, but `use:enhance` and `SuperDebug` need the DOM.      |
| [`formsnap`](https://www.npmjs.com/package/formsnap)                           | Doesn't run  | All        |             | Its components render HTML elements such as `label` and `div`. Use Superforms with native fields instead. |
| [`felte`](https://www.npmjs.com/package/felte)                                 | Doesn't run  |            |             | It binds forms through an action on a `form` element.                                                     |
| [`@tanstack/svelte-form`](https://www.npmjs.com/package/@tanstack/svelte-form) | Works        | All        | Passes      | Fields get their values from an `input`, and validation runs as they change.                              |
| [`valibot`](https://www.npmjs.com/package/valibot)                             | Works        |            | Passes      | Its schemas and validation are plain JavaScript.                                                          |

## Browser extensions

| Package                                                                  | Status      | Components | Render test | Notes                         |
| ------------------------------------------------------------------------ | ----------- | ---------- | ----------- | ----------------------------- |
| [`wxt`](https://www.npmjs.com/package/wxt)                               | Doesn't run |            |             | It builds browser extensions. |
| [`@crxjs/vite-plugin`](https://www.npmjs.com/package/@crxjs/vite-plugin) | Doesn't run |            |             | It builds browser extensions. |
