---
title: Units and safe areas
---

CSS lengths mean the same thing on a device as in a mobile browser: `px` is the device-independent pixel, `rem` scales with the user's text size, and viewport units measure the screen. On a device, those translate to the platform's own measures.

## `px`

A `px` is a point on iOS and a dp on Android, the same unit that UIKit and Android Views lay out in. A button that's 44px tall is 44 points tall, which happens to be the smallest tap target Apple recommends:

```css
button {
  min-height: 44px;
  padding: 0 16px;
}
```

The core snaps every length to 1/64px, as Chromium does, which puts your layout on the same positions as in Chrome. Each platform then rounds those positions to device pixels when it draws. The absolute units keep CSS's fixed ratios to `px` (`1in` is `96px` and `1pt` is `4/3px`, for example), which means they have nothing to do with physical size on a phone, the same as in a browser.

On a device, `window.devicePixelRatio` is the screen's scale (`3` on most current phones), the same as in a mobile browser.

## `rem` and `em`

The root font size starts at 16px multiplied by the system text size, which is either Dynamic Type on iOS or the font scale in Android's settings. Text you haven't sized follows it, as does everything you size in `rem` or `em`. Text sized in `px` doesn't.

`px` is the wrong unit for text that should grow with the user's setting...

```css
/* stays 17px at every text size */
p {
  font-size: 17px;
}
```

...and `rem` the right one:

```css
/* 17px at the default size, and larger when the user asks for it */
p {
  font-size: 1.0625rem;
}
```

For the same reason, don't set the root font size in `px`, because that pins every `rem` in the app. A percentage keeps the scaling:

```css
html {
  font-size: 100%;
}
```

When the user changes the text size while your app is running, the core restyles and lays out the whole tree again. Media queries in `em` or `rem` measure against the initial font size, as in a browser, so at larger text sizes an `em` breakpoint sits at a wider viewport.

To try a text size without opening the device's settings, use the driver's [`prefer`](driver#prefer) op (`font-scale=2`, for example). [`sveltenative verify`](verifying-an-app) also checks each device at the largest text size.

## `lh` and `rlh`

`lh` uses the element's own line height, and `rlh` uses the root element's, as in a browser. When the line height is `normal`, both units use the height that the font specifies. Inside `font-size` and `line-height` themselves, `lh` refers to the parent's line height. Tailwind's `h-lh` and `min-h-lh` utilities use `lh` to make a box one line of its text tall.

## Viewport units

`vw` and `vh` measure the app's view, which covers the whole screen, including the areas behind the status bar and the home indicator. `vmin` and `vmax` work as usual. Since a native app has no browser toolbar to hide, the small, large, and dynamic variants (`svh`, `lvh`, `dvh`, and their `vw` siblings) all equal `vh`.

The soft keyboard doesn't change them either. Instead, as in mobile browsers, `visualViewport.height` shrinks by the keyboard's height and `visualViewport` fires `resize`:

```ts
visualViewport?.addEventListener("resize", () => {
  // the keyboard opened or closed
  console.log(visualViewport?.height);
});
```

`innerWidth` and `innerHeight` report the view's size in `px`, which changes when the device rotates. Every viewport unit updates along with it.

## Safe areas

A native app always draws edge to edge, as if every page set `viewport-fit=cover`. Your content runs under the status bar, the Dynamic Island, the home indicator, and any display cutout. `env(safe-area-inset-*)` tells you how much to keep clear:

```css
main {
  padding: calc(env(safe-area-inset-top) + 24px)
    calc(env(safe-area-inset-right) + 20px)
    calc(env(safe-area-inset-bottom) + 24px)
    calc(env(safe-area-inset-left) + 20px);
}
```

The four insets are `safe-area-inset-top`, `safe-area-inset-right`, `safe-area-inset-bottom`, and `safe-area-inset-left`, in `px`. On iOS they come from the view's safe area, and on Android from the system bars and the display cutout. The core restyles whatever uses them each time they change, which happens when the device rotates.

`env()` works anywhere a value can go, including inside `calc()` and in custom properties, because the core resolves it after `var()`. For any other name, the core uses the fallback, which means `env(keyboard-inset-height, 0px)` is `0px` on a device.

Inside a native sheet or dialog from [`@sveltenative/ui`](tiers-of-ui), `env()` reports that sheet's own insets rather than the screen's.

On the web, a browser reports these insets only when the page opts in. To get them, add `viewport-fit=cover` to the viewport meta tag in your `index.html`:

```html
<!--- file: index.html --->
<meta
  name="viewport"
  content="width=device-width, initial-scale=1, viewport-fit=cover"
/>
```

Without it, every inset is `0px` in a browser, which quietly shrinks your padding on the web only.
