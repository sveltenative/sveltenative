---
title: Images
---

An `<img>` on iOS and Android is a native image view, which the core sizes and positions by the same rules as Chromium. The host downloads and decodes the image itself, with Nuke on iOS and Coil on Android:

```svelte
<img
  class="photo"
  src={post.image.src}
  alt={post.image.alt}
  width={post.image.width}
  height={post.image.height}
  loading="lazy"
/>

<style>
  .photo {
    width: 100%;
    height: auto;
    max-height: 360px;
    object-fit: cover;
    border-radius: 12px;
  }
</style>
```

## Sources

`src` takes an absolute URL, a `data:` URL, or a path that resolves against the app's page origin. In development, the page origin is the dev server. In a release build, it's the `app.origin` option of the Vite plugin (`https://localhost` by default). The host answers requests to that origin from the files bundled into the app. An image in your public folder, or one you import so that Vite emits it, therefore loads offline, while every other URL goes to the network. The [release builds](building-for-release) guide covers the page origin in more detail.

Each platform decodes whatever formats its own image stack supports, which covers PNG, JPEG, GIF, and WebP on both. SVG files work too, in an `<img>`, an `<input type="image">`, or a `background-image`. The core sizes them by Chromium's rules for an SVG's natural size and draws them at the size and screen scale they're shown at, so they stay sharp.

Only `src` counts on native, though. `srcset`, `sizes`, and the `<source>` elements of a `<picture>` are ignored there, while the web build still uses them. Since the host downsamples every image to the size it's drawn at, a large `src` costs you download time but not much memory.

## Sizing

Until an image loads, the core doesn't know its natural size. If the image has no size of its own, it takes up no space at first and then pushes the content below it down when it arrives.

The `width` and `height` attributes fix that. They act as presentational hints, as in a browser, and they give the image its aspect ratio before it loads. With them, CSS like `width: 100%; height: auto` reserves the right height straight away.

Once the host reports the natural size, the core lays the image out as a replaced element and computes `object-fit` and `object-position` into the rectangle the host draws. `aspect-ratio`, `max-width`, and `border-radius` work as you'd expect. The natural size is in pixels, and each pixel becomes one CSS pixel, as it does in a browser for an image with no density descriptor.

## Loading

By default, the host starts downloading as soon as `src` is set. With `loading="lazy"`, it waits until it creates the image's view, which happens when the image comes within one viewport length of the visible part of its scroll container. We recommend `loading="lazy"` for anything in a long list, so that the images you can't see yet don't compete with the ones you can.

When the natural size arrives, the element fires `load` and sets `naturalWidth`, `naturalHeight`, `complete`, and `currentSrc`. A failed download fires `error`. Because the hosts always decode off the main thread, the `decoding` attribute has no effect. There's no `img.decode()` either.

When an image fails to load, it draws Chromium's fallback. If the image has `alt` text, or if it has no `width` and `height`, it becomes an inline box that holds the broken-image icon and the `alt` text. If the image has a `width` and a `height` and no `alt` text, it keeps that size and draws a thin gray frame with the icon in its corner.

## Caching

Both hosts keep images in a memory cache and a disk cache, so an image that scrolls back into view or shows up again on another screen doesn't download twice. On Android, image requests carry the app's cookies, because Coil downloads through the same OkHttp client as `fetch`.

## Background images

Gradients and `url()` images in `background-image` draw on every platform, with `background-size`, `background-position`, `background-repeat` (including `space` and `round`), `background-origin`, `background-clip` (including `text`), and several layers. A `url()` background loads through the same pipeline and caches as an `<img>`.

## Limits

- images in `content` and `@counter-style` rules are ignored

## Images in headless tests

The headless host has no image decoder. Instead, it reads the natural size from the header of a PNG, GIF, WebP, or JPEG file, or from the root element of an SVG file. By default, the [headless test harness](headless-tests) reads `data:` URLs this way. Its `images` option gives any other `src` a natural size:

```ts
import { render } from "@sveltenative/core/headless";
import Feed from "./Feed.svelte";

const app = render(Feed, { images: () => [1200, 800] });
```
